/**
 * Coverage for the transport layer. BroadcastChannel exists natively in
 * Node ≥ 18 so the local transport is tested for real; the HTTP relay is
 * tested against a stubbed `fetch` (including the 429 backoff contract);
 * WebRTC is absent under Node, which is itself the degradation contract
 * `createDefaultTransports` must honour.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
	BroadcastChannelTransport,
	createDefaultTransports,
	createTransport,
	HttpRelayTransport,
	ManualTransport,
	MAX_QR_CHUNK_BYTES,
	MultiTransport,
	webRtcAvailable,
	type CosignTransport,
} from '../transports.js';

const tick = (ms = 25) => new Promise((r) => setTimeout(r, ms));

describe('BroadcastChannelTransport', () => {
	it('delivers between two transports on the same session', async () => {
		const a = new BroadcastChannelTransport('sess-bc');
		const b = new BroadcastChannelTransport('sess-bc');
		try {
			await a.send('init', 'cosign', 'sealed-body');
			await tick();
			expect(await b.receive('cosign')).toEqual(['sealed-body']);
			// Drained after receive; role-addressing keeps other roles empty.
			expect(await b.receive('cosign')).toEqual([]);
			expect(await b.receive('init')).toEqual([]);
		} finally {
			a.close();
			b.close();
		}
	});
});

describe('ManualTransport', () => {
	it('emits the outbound head, advances, and reports drain', async () => {
		const emitted: string[] = [];
		let drained = 0;
		const t = new ManualTransport({
			onOutboundMessage: (_f, _t, body) => emitted.push(body),
			onOutboundDrained: () => {
				drained++;
			},
		});
		await t.send('init', 'cosign', 'msg-1');
		await t.send('init', 'cosign', 'msg-2');
		expect(emitted).toEqual(['msg-1']); // head emitted once, queue holds the rest
		expect(t.peekOutboundHead()).toBe('msg-1');
		expect(t.advanceOutboundHead()).toBe(true);
		expect(t.peekOutboundHead()).toBe('msg-2');
		expect(t.advanceOutboundHead()).toBe(false);
		expect(drained).toBe(1);
		t.close();
	});

	it('chunks oversize messages and reassembles them on inject', async () => {
		const emitted: string[] = [];
		const sender = new ManualTransport({ onOutboundMessage: (_f, _t, body) => emitted.push(body) });
		const receiver = new ManualTransport({ onOutboundMessage: () => undefined });
		const big = 'A'.repeat(MAX_QR_CHUNK_BYTES * 2 + 100);
		await sender.send('init', 'cosign', big);

		// Head + queue are all chunks with the M:{part}:{total}: prefix.
		const chunks: string[] = [];
		chunks.push(sender.peekOutboundHead());
		while (sender.advanceOutboundHead()) chunks.push(sender.peekOutboundHead());
		expect(chunks.length).toBe(3);
		expect(chunks[0].startsWith('M:1:3:')).toBe(true);
		expect(chunks[2].startsWith('M:3:3:')).toBe(true);

		// Reassembly: incomplete until the last chunk arrives.
		expect(receiver.injectMessage('cosign', chunks[0])).toBe(false);
		expect(receiver.injectMessage('cosign', chunks[1])).toBe(false);
		expect(receiver.injectMessage('cosign', chunks[2])).toBe(true);
		expect(await receiver.receive('cosign')).toEqual([big]);
		sender.close();
		receiver.close();
	});

	it('waitForInject resolves on message arrival and rejects on timeout', async () => {
		vi.useFakeTimers();
		try {
			const t = new ManualTransport({ onOutboundMessage: () => undefined });
			const waiting = t.waitForInject(1_000);
			t.injectMessage('init', 'hello');
			await expect(waiting).resolves.toBeUndefined();

			const expiring = t.waitForInject(1_000);
			const assertion = expect(expiring).rejects.toThrow(/timed out/i);
			await vi.advanceTimersByTimeAsync(1_001);
			await assertion;
			t.close();
		} finally {
			vi.useRealTimers();
		}
	});

	it('demo mode cross-posts to the peer transport automatically', async () => {
		const init = new ManualTransport({ onOutboundMessage: () => undefined });
		const cosign = new ManualTransport({ onOutboundMessage: () => undefined });
		try {
			expect(init.isDemoModeEnabled()).toBe(false);
			init.enableDemoMode('sess-demo', 'init');
			cosign.enableDemoMode('sess-demo', 'cosign');
			expect(init.isDemoModeEnabled()).toBe(true);

			await init.send('init', 'cosign', 'sealed-demo-msg');
			await tick(50);
			expect(await cosign.receive('cosign')).toEqual(['sealed-demo-msg']);
		} finally {
			init.close();
			cosign.close();
		}
	});
});

/** In-memory child transport for MultiTransport tests. */
const stub = (name: string): CosignTransport & { sent: string[]; queue: string[] } => ({
	name,
	sent: [],
	queue: [],
	async send(_f, _t, body) {
		this.sent.push(body);
	},
	async receive() {
		const q = this.queue;
		this.queue = [];
		return q;
	},
	close() {
		/* noop */
	},
});

describe('MultiTransport', () => {
	it('fans out sends and merges receives, surviving a failing child', async () => {
		const a = stub('a');
		const b = stub('b');
		const broken: CosignTransport = {
			name: 'broken',
			send: async () => {
				throw new Error('down');
			},
			receive: async () => {
				throw new Error('down');
			},
			close: () => undefined,
		};
		const multi = new MultiTransport([a, broken, b]);
		expect(multi.name).toBe('a + broken + b');

		await multi.send('init', 'cosign', 'x');
		expect(a.sent).toEqual(['x']);
		expect(b.sent).toEqual(['x']);

		a.queue = ['m1'];
		b.queue = ['m2'];
		expect(await multi.receive('cosign')).toEqual(['m1', 'm2']);
	});
});

describe('HttpRelayTransport', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	it('creates the session once, sends and receives', async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		fetchMock.mockResolvedValueOnce(new Response('[]', { status: 201 })); // ensureSession
		fetchMock.mockResolvedValueOnce(new Response('', { status: 200 })); // send
		fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(['sealed']), { status: 200 })); // receive

		const t = new HttpRelayTransport('https://relay.test/', 'sess-1');
		expect(t.name).toBe('HTTP relay (relay.test)');
		await t.send('init', 'cosign', 'sealed');
		expect(await t.receive('init')).toEqual(['sealed']);

		expect(fetchMock).toHaveBeenCalledTimes(3);
		const [sessionUrl, sessionInit] = fetchMock.mock.calls[0];
		expect(sessionUrl).toBe('https://relay.test/sess-1');
		expect(sessionInit.method).toBe('POST');
		const [sendUrl, sendInit] = fetchMock.mock.calls[1];
		expect(sendUrl).toBe('https://relay.test/message/sess-1');
		expect(JSON.parse(sendInit.body)).toEqual({
			session_id: 'sess-1',
			from: 'init',
			to: ['cosign'],
			body: 'sealed',
		});
		expect(fetchMock.mock.calls[2][0]).toBe('https://relay.test/message/sess-1/init');
	});

	it('treats 404 on receive as an empty inbox and throws on send failure', async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		fetchMock.mockResolvedValueOnce(new Response('[]', { status: 201 }));
		fetchMock.mockResolvedValueOnce(new Response('', { status: 404 }));
		fetchMock.mockResolvedValueOnce(new Response('boom', { status: 500 }));

		const t = new HttpRelayTransport('https://relay.test', 'sess-2');
		expect(await t.receive('init')).toEqual([]);
		await expect(t.send('init', 'cosign', 'x')).rejects.toThrow(/Relay send failed: 500/);
	});

	it('backs off after a 429 and honours Retry-After before the next call', async () => {
		vi.useFakeTimers();
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		fetchMock.mockResolvedValueOnce(new Response('[]', { status: 201 }));
		fetchMock.mockResolvedValueOnce(
			new Response('', { status: 429, headers: { 'Retry-After': '1' } }),
		);

		const t = new HttpRelayTransport('https://relay.test', 'sess-3');
		expect(await t.receive('init')).toEqual([]); // 429 swallowed
		expect(fetchMock).toHaveBeenCalledTimes(2);

		fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(['late']), { status: 200 }));
		const pending = t.receive('init');
		await vi.advanceTimersByTimeAsync(0);
		expect(fetchMock).toHaveBeenCalledTimes(2); // still cooling down
		await vi.advanceTimersByTimeAsync(1_000);
		expect(await pending).toEqual(['late']);
		expect(fetchMock).toHaveBeenCalledTimes(3);
	});
});

describe('factories', () => {
	it('createTransport validates its inputs', () => {
		expect(() => createTransport('relay', 's')).toThrow(/relay URL/i);
		expect(() => createTransport('manual', 's')).toThrow(/callbacks/i);
		expect(() => createTransport('webrtc', 's')).toThrow(/relay URL/i);
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		expect(() => createTransport('carrier-pigeon' as any, 's')).toThrow(/Unknown transport/);
		const bc = createTransport('broadcastchannel', 's');
		bc.close();
	});

	it('createDefaultTransports degrades to BC + relay where WebRTC is absent (Node)', () => {
		expect(webRtcAvailable()).toBe(false);

		const localOnly = createDefaultTransports('sess-x');
		expect(localOnly.name).toBe('BroadcastChannel (local)');
		localOnly.close();

		const withRelay = createDefaultTransports('sess-x', 'https://relay.test', 'init');
		expect(withRelay.name).toBe('BroadcastChannel (local) + HTTP relay (relay.test)');
		withRelay.close();
	});
});
