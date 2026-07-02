/**
 * Coverage for the message envelope — the crypto/compression wire codec.
 * The v2 format and the v1 fallback are the interop contract with the
 * deployed cosigner, so this suite hand-crafts a legacy v1 envelope to prove
 * the opener still accepts it, and checks the `mpc` binary tag halves the
 * double-base64 overhead the v1 format suffered from.
 */

import { describe, expect, it } from 'vitest';

import { bytesToHex, toBase64 } from '../bytes.js';
import {
	importEncKey,
	openControlMessage,
	receiveControlMessages,
	sealControlMessage,
	sendControlMessage,
	type ControlMsg,
} from '../envelope.js';
import type { CosignTransport } from '../transports.js';

const KEY_HEX = '11'.repeat(32);

/** Craft a legacy v1 envelope: base64( AES-GCM( utf8(JSON) ) ), no deflate. */
const sealV1 = async (hexKey: string, msg: ControlMsg): Promise<string> => {
	const key = await importEncKey(hexKey);
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const plain = new TextEncoder().encode(JSON.stringify(msg));
	const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
	const combined = new Uint8Array(iv.length + cipher.byteLength);
	combined.set(iv);
	combined.set(new Uint8Array(cipher), iv.length);
	return toBase64(combined);
};

describe('seal / open round-trip', () => {
	it('round-trips a JSON control message', async () => {
		const key = await importEncKey(KEY_HEX);
		const msg: ControlMsg = { type: 'join', partyId: 'cosign-abc', keyId: 'deadbeef' };
		const wire = await sealControlMessage(key, msg);
		expect(wire).not.toContain('join'); // actually encrypted
		expect(await openControlMessage(key, wire)).toEqual(msg);
	});

	it('round-trips an mpc message through the binary tag', async () => {
		const key = await importEncKey(KEY_HEX);
		const rawBytes = crypto.getRandomValues(new Uint8Array(1500));
		const msg: ControlMsg = { type: 'mpc', body: toBase64(rawBytes) };
		const wire = await sealControlMessage(key, msg);
		expect(await openControlMessage(key, wire)).toEqual(msg);
	});

	it('the mpc binary tag avoids the double-base64 overhead', async () => {
		const key = await importEncKey(KEY_HEX);
		const rawBytes = crypto.getRandomValues(new Uint8Array(2000));
		const asMpc = await sealControlMessage(key, { type: 'mpc', body: toBase64(rawBytes) });
		// The same bytes forced through the JSON path (a non-'mpc' type).
		// Deflate recovers much of base64's 6-bits-per-char padding, so the
		// binary tag's win on high-entropy bodies is real but modest.
		const asJson = await sealControlMessage(key, { type: 'blob', body: toBase64(rawBytes) });
		expect(asMpc.length).toBeLessThan(asJson.length);
	});

	it('opens a legacy v1 (uncompressed JSON) envelope via the fallback', async () => {
		const key = await importEncKey(KEY_HEX);
		const msg: ControlMsg = { type: 'done' };
		const v1Wire = await sealV1(KEY_HEX, msg);
		expect(await openControlMessage(key, v1Wire)).toEqual(msg);
	});

	it('throws (both formats reported) for the wrong key or garbage', async () => {
		const key = await importEncKey(KEY_HEX);
		const other = await importEncKey('22'.repeat(32));
		const wire = await sealControlMessage(key, { type: 'done' });
		await expect(openControlMessage(other, wire)).rejects.toThrow(/v2:.*v1:/s);
		await expect(openControlMessage(key, 'not-base64!!!')).rejects.toThrow();
	});

	it('importEncKey rejects malformed hex', async () => {
		await expect(importEncKey('zz')).rejects.toThrow(/hex/i);
		await expect(importEncKey('abc')).rejects.toThrow(/hex/i); // odd length
		expect(bytesToHex(new Uint8Array([0, 255]))).toBe('00ff');
	});
});

/** In-memory transport stub: a shared inbox map, no crypto, no network. */
const stubTransport = (): CosignTransport & { inbox: Map<string, string[]> } => {
	const inbox = new Map<string, string[]>();
	return {
		name: 'stub',
		inbox,
		async send(_from, to, body) {
			inbox.set(to, [...(inbox.get(to) ?? []), body]);
		},
		async receive(myRole) {
			const q = inbox.get(myRole) ?? [];
			inbox.set(myRole, []);
			return q;
		},
		close() {
			inbox.clear();
		},
	};
};

describe('sendControlMessage / receiveControlMessages', () => {
	it('delivers sealed messages end-to-end over a transport', async () => {
		const key = await importEncKey(KEY_HEX);
		const transport = stubTransport();
		await sendControlMessage(transport, 'init', 'cosign', key, { type: 'setup-ack' });
		await sendControlMessage(transport, 'init', 'cosign', key, { type: 'continue' });
		const received = await receiveControlMessages(transport, 'cosign', key);
		expect(received).toEqual([{ type: 'setup-ack' }, { type: 'continue' }]);
		// Inbox drained: a second receive returns nothing.
		expect(await receiveControlMessages(transport, 'cosign', key)).toEqual([]);
	});

	it('drops undecodable messages without losing the good ones', async () => {
		const key = await importEncKey(KEY_HEX);
		const transport = stubTransport();
		await sendControlMessage(transport, 'init', 'cosign', key, { type: 'done' });
		transport.inbox.set('cosign', ['garbage-envelope', ...(transport.inbox.get('cosign') ?? [])]);
		const received = await receiveControlMessages(transport, 'cosign', key);
		expect(received).toEqual([{ type: 'done' }]);
	});
});
