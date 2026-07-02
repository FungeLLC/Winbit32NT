/**
 * @fileoverview Pluggable transport layer for WB32COSIGN MPC sessions —
 * message delivery separated from the MPC protocol, so co-signing works over
 * whatever pipe is available. Ported from the original WINBIT32
 * `cosignTransports.ts`; the relay HTTP API and chunk format are unchanged,
 * so these transports interoperate with the deployed cosigner and relay.
 *
 * Available transports:
 *   - BroadcastChannelTransport — same origin / same device, zero config
 *     (Node ≥ 18 has BroadcastChannel too, so this works headless).
 *   - HttpRelayTransport — cross-device via any HTTP relay server, with
 *     429-aware exponential backoff.
 *   - ManualTransport — air-gapped copy-paste / QR, chunking large messages.
 *   - WebRTCTransport — peer-to-peer data channel (relay does signalling).
 *   - MultiTransport — fan-out over several, first delivery wins.
 */

// ── Interface ────────────────────────────────────────────────────────

export interface CosignTransport {
	readonly name: string;
	send(from: string, to: string, encryptedBody: string): Promise<void>;
	receive(myRole: string): Promise<string[]>;
	close(): void;
}

export type TransportType = 'broadcastchannel' | 'relay' | 'manual' | 'qr' | 'webrtc';

/** Typical outbound-message count for a DKLS/Schnorr 2-party sign (each side ~4). */
export const WB32COSIGN_MANUAL_MPC_ROUND_ESTIMATE = 4;

/** Max bytes for a single QR payload; larger messages are chunked. */
export const MAX_QR_CHUNK_BYTES = 2200;

/** Chunk prefix `M:{part}:{total}:{data}` — colons never appear in base64. */
const CHUNK_PREFIX = 'M:';

// ── BroadcastChannel (same-origin, zero config) ──────────────────────

export class BroadcastChannelTransport implements CosignTransport {
	readonly name = 'BroadcastChannel (local)';
	private channel: BroadcastChannel;
	private inbox = new Map<string, string[]>();

	constructor(sessionId: string) {
		this.channel = new BroadcastChannel(`wb32cosign-${sessionId}`);
		this.channel.onmessage = (ev: MessageEvent) => {
			const { to, body } = (ev.data ?? {}) as { to?: string; body?: string };
			if (!to || !body) return;
			const queue = this.inbox.get(to) ?? [];
			queue.push(body);
			this.inbox.set(to, queue);
		};
	}

	async send(from: string, to: string, encryptedBody: string): Promise<void> {
		this.channel.postMessage({ from, to, body: encryptedBody });
	}

	async receive(myRole: string): Promise<string[]> {
		const queue = this.inbox.get(myRole) ?? [];
		if (queue.length === 0) return [];
		this.inbox.set(myRole, []);
		return queue;
	}

	close(): void {
		this.channel.close();
	}
}

// ── HTTP relay (works with any relay implementing the API) ───────────

const RELAY_START_RETRIES = 2;
const RATE_LIMIT_INITIAL_DELAY_MS = 2_000;
const RATE_LIMIT_MAX_DELAY_MS = 30_000;

/**
 * Parse the `Retry-After` header. RFC 7231 allows integer seconds or an
 * HTTP-date; we accept the integer form (the only one a sane rate-limiter
 * produces) and clamp so a misbehaving server can't stall the session.
 */
const parseRetryAfterSeconds = (header: string | null): number | null => {
	if (!header) return null;
	const n = parseInt(header.trim(), 10);
	if (!Number.isFinite(n) || n < 0) return null;
	return Math.min(n, RATE_LIMIT_MAX_DELAY_MS / 1000);
};

/**
 * Exponentially-growing "do not call before" timestamp for a rate-limited
 * URL family. Shared between ensureSession/send/receive because they hit the
 * same origin — one 429 anywhere and every call honours the cooldown.
 */
class RateLimitBackoff {
	private notBeforeMs = 0;
	private nextDelayMs = RATE_LIMIT_INITIAL_DELAY_MS;

	delayBeforeNext(): number {
		const remaining = this.notBeforeMs - Date.now();
		return remaining > 0 ? remaining : 0;
	}

	noteRateLimited(retryAfterSeconds: number | null): void {
		const explicitMs = retryAfterSeconds !== null ? retryAfterSeconds * 1000 : this.nextDelayMs;
		this.notBeforeMs = Date.now() + explicitMs;
		this.nextDelayMs = Math.min(this.nextDelayMs * 2, RATE_LIMIT_MAX_DELAY_MS);
	}

	noteOk(): void {
		this.notBeforeMs = 0;
		this.nextDelayMs = RATE_LIMIT_INITIAL_DELAY_MS;
	}
}

const sleepForBackoff = async (backoff: RateLimitBackoff): Promise<void> => {
	const wait = backoff.delayBeforeNext();
	if (wait > 0) {
		await new Promise((r) => setTimeout(r, wait));
	}
};

export class HttpRelayTransport implements CosignTransport {
	readonly name: string;
	private relayUrl: string;
	private sessionId: string;
	private started = false;
	private backoff = new RateLimitBackoff();

	constructor(relayUrl: string, sessionId: string) {
		this.relayUrl = relayUrl.replace(/\/+$/, '');
		this.sessionId = sessionId;
		this.name = `HTTP relay (${this.relayUrl.replace(/^https?:\/\//, '').split('/')[0]})`;
	}

	private async ensureSession(): Promise<void> {
		if (this.started) return;
		for (let attempt = 0; attempt <= RELAY_START_RETRIES; attempt++) {
			await sleepForBackoff(this.backoff);
			try {
				const resp = await fetch(`${this.relayUrl}/${this.sessionId}`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify([]),
				});
				if (resp.ok || resp.status === 201 || resp.status === 409) {
					this.started = true;
					this.backoff.noteOk();
					return;
				}
				if (resp.status === 429) {
					this.backoff.noteRateLimited(parseRetryAfterSeconds(resp.headers.get('Retry-After')));
					console.warn(
						`[HttpRelay] ensureSession attempt ${attempt}: 429 — backing off for ${this.backoff.delayBeforeNext()}ms`,
					);
					continue;
				}
				console.warn(`[HttpRelay] ensureSession attempt ${attempt}: ${resp.status}`);
			} catch (err) {
				console.warn(`[HttpRelay] ensureSession attempt ${attempt}:`, (err as Error)?.message);
			}
		}
		this.started = true;
	}

	async send(from: string, to: string, encryptedBody: string): Promise<void> {
		await this.ensureSession();
		await sleepForBackoff(this.backoff);
		const response = await fetch(`${this.relayUrl}/message/${this.sessionId}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				session_id: this.sessionId,
				from,
				to: [to],
				body: encryptedBody,
			}),
		});
		if (response.status === 429) {
			// Soft failure: the MPC layer retries on its next round-trip,
			// by which time the cooldown will have elapsed.
			this.backoff.noteRateLimited(parseRetryAfterSeconds(response.headers.get('Retry-After')));
			console.warn(`[HttpRelay] send 429 — backing off for ${this.backoff.delayBeforeNext()}ms`);
			return;
		}
		if (!response.ok) {
			const text = await response.text().catch(() => '');
			throw new Error(`Relay send failed: ${response.status} ${text}`);
		}
		this.backoff.noteOk();
	}

	async receive(myRole: string): Promise<string[]> {
		await this.ensureSession();
		await sleepForBackoff(this.backoff);
		const response = await fetch(
			`${this.relayUrl}/message/${this.sessionId}/${encodeURIComponent(myRole)}`,
			{ method: 'GET' },
		);
		if (response.status === 429) {
			this.backoff.noteRateLimited(parseRetryAfterSeconds(response.headers.get('Retry-After')));
			console.warn(`[HttpRelay] receive 429 — backing off for ${this.backoff.delayBeforeNext()}ms`);
			return [];
		}
		if (!response.ok) {
			if (response.status === 404) return [];
			throw new Error(`Relay receive failed: ${response.status}`);
		}
		this.backoff.noteOk();
		return response.json() as Promise<string[]>;
	}

	close(): void {
		/* nothing to clean up */
	}
}

// ── Manual (air-gapped copy-paste / QR) ──────────────────────────────

export interface ManualTransportCallbacks {
	onOutboundMessage: (from: string, to: string, body: string) => void;
	/** Called when advanceOutboundHead() empties the queue (show scan/paste UI). */
	onOutboundDrained?: () => void;
}

/** Delay between auto-advance steps in demo mode (ms). */
const DEMO_ADVANCE_MS = 350;

export class ManualTransport implements CosignTransport {
	readonly name = 'Manual (copy-paste)';
	private inbox = new Map<string, string[]>();
	private outQueue: Array<{ from: string; to: string; body: string }> = [];
	private callbacks: ManualTransportCallbacks;
	private injectWaiters: Array<() => void> = [];
	private chunkAccum = new Map<string, Map<number, string>>();
	private demoChannel: BroadcastChannel | null = null;

	constructor(callbacks: ManualTransportCallbacks) {
		this.callbacks = callbacks;
	}

	/**
	 * Demo mode: outbound messages are cross-posted on a BroadcastChannel so
	 * the peer ManualTransport in the same browser auto-receives them. The
	 * outbound queue still fills (QRs display) and auto-drains.
	 */
	enableDemoMode(sessionId: string, myRole: string): void {
		if (this.demoChannel) return;
		this.demoChannel = new BroadcastChannel(`wb32cosign-demo-${sessionId}`);
		this.demoChannel.onmessage = (ev: MessageEvent) => {
			const { to, body } = (ev.data ?? {}) as { to?: string; body?: string };
			if (to !== myRole || !body) return;
			this.injectMessage(to, body);
			setTimeout(() => this.autoDrainOutQueue(), DEMO_ADVANCE_MS);
		};
	}

	isDemoModeEnabled(): boolean {
		return !!this.demoChannel;
	}

	private autoDrainOutQueue(): void {
		if (this.outQueue.length === 0) return;
		this.outQueue.shift();
		if (this.outQueue.length > 0) {
			this.emitOutboundHead();
			setTimeout(() => this.autoDrainOutQueue(), DEMO_ADVANCE_MS);
		} else {
			this.callbacks.onOutboundDrained?.();
		}
	}

	private emitOutboundHead(): void {
		const h = this.outQueue[0];
		if (h) this.callbacks.onOutboundMessage(h.from, h.to, h.body);
		else this.callbacks.onOutboundDrained?.();
	}

	async send(from: string, to: string, encryptedBody: string): Promise<void> {
		const wasEmpty = this.outQueue.length === 0;
		if (encryptedBody.length <= MAX_QR_CHUNK_BYTES) {
			this.outQueue.push({ from, to, body: encryptedBody });
		} else {
			const dataSize = MAX_QR_CHUNK_BYTES - 12;
			const total = Math.ceil(encryptedBody.length / dataSize);
			for (let i = 0; i < total; i++) {
				const chunk = encryptedBody.slice(i * dataSize, (i + 1) * dataSize);
				this.outQueue.push({ from, to, body: `${CHUNK_PREFIX}${i + 1}:${total}:${chunk}` });
			}
		}
		if (wasEmpty && this.outQueue.length > 0) this.emitOutboundHead();
		if (this.demoChannel) {
			this.demoChannel.postMessage({ from, to, body: encryptedBody });
		}
	}

	/**
	 * Air-gap UI: the current QR has been shown/scanned — advance to the next.
	 * @returns true if another QR is now active; false if the queue drained.
	 */
	advanceOutboundHead(): boolean {
		if (this.outQueue.length === 0) return false;
		this.outQueue.shift();
		if (this.outQueue.length > 0) {
			this.emitOutboundHead();
			return true;
		}
		this.callbacks.onOutboundDrained?.();
		return false;
	}

	peekOutboundHead(): string {
		return this.outQueue[0]?.body ?? '';
	}

	/**
	 * Inject a message (or chunk) received from the other party.
	 * @returns true when a complete message reached the inbox; false while
	 * chunks are still being collected.
	 */
	injectMessage(to: string, encryptedBody: string): boolean {
		const m = encryptedBody.match(/^M:(\d+):(\d+):(.+)$/s);
		if (m) {
			const part = parseInt(m[1], 10);
			const total = parseInt(m[2], 10);
			const data = m[3];
			const key = `${to}:${total}`;
			if (part === 1) this.chunkAccum.delete(key);
			if (!this.chunkAccum.has(key)) this.chunkAccum.set(key, new Map());
			const acc = this.chunkAccum.get(key)!;
			acc.set(part, data);
			if (acc.size >= total) {
				const parts: string[] = [];
				for (let i = 1; i <= total; i++) parts.push(acc.get(i) ?? '');
				this.chunkAccum.delete(key);
				const queue = this.inbox.get(to) ?? [];
				queue.push(parts.join(''));
				this.inbox.set(to, queue);
				this.wakeWaiters();
				return true;
			}
			return false;
		}
		const queue = this.inbox.get(to) ?? [];
		queue.push(encryptedBody);
		this.inbox.set(to, queue);
		this.wakeWaiters();
		return true;
	}

	async receive(myRole: string): Promise<string[]> {
		const queue = this.inbox.get(myRole) ?? [];
		if (queue.length === 0) return [];
		this.inbox.set(myRole, []);
		return queue;
	}

	waitForInject(timeoutMs = 120_000): Promise<void> {
		return new Promise((resolve, reject) => {
			const timer = setTimeout(
				() => reject(new Error('Manual transport: timed out waiting for injected message')),
				timeoutMs,
			);
			this.injectWaiters.push(() => {
				clearTimeout(timer);
				resolve();
			});
		});
	}

	private wakeWaiters(): void {
		for (const wake of this.injectWaiters) wake();
		this.injectWaiters = [];
	}

	close(): void {
		this.wakeWaiters();
		this.outQueue = [];
		this.chunkAccum.clear();
		if (this.demoChannel) {
			this.demoChannel.close();
			this.demoChannel = null;
		}
	}
}

// ── Multi (fan-out; first delivery wins) ─────────────────────────────

/**
 * Sends every message to **all** child transports and waits for all to
 * settle. WebRTCTransport.send is fail-fast (drops when the data channel is
 * not open), so it is safe alongside HttpRelayTransport here.
 */
export class MultiTransport implements CosignTransport {
	readonly name: string;
	private transports: CosignTransport[];

	constructor(transports: CosignTransport[]) {
		this.transports = transports;
		this.name = transports.map((t) => t.name).join(' + ');
	}

	async send(from: string, to: string, encryptedBody: string): Promise<void> {
		await Promise.allSettled(this.transports.map((t) => t.send(from, to, encryptedBody)));
	}

	async receive(myRole: string): Promise<string[]> {
		const settled = await Promise.allSettled(this.transports.map((t) => t.receive(myRole)));
		const all: string[] = [];
		for (const r of settled) {
			if (r.status === 'fulfilled') all.push(...r.value);
		}
		return all;
	}

	close(): void {
		for (const t of this.transports) t.close();
	}
}

// ── WebRTC (peer-to-peer data channel) ───────────────────────────────

const SIGNAL_POLL_MS = 800;
const ICE_SERVERS: RTCIceServer[] = [
	{ urls: 'stun:stun.l.google.com:19302' },
	{ urls: 'stun:stun1.l.google.com:19302' },
];

interface SignalEnvelope {
	type: 'offer' | 'answer' | 'candidate';
	sdp?: string;
	candidate?: RTCIceCandidateInit;
}

/** True where RTCPeerConnection exists (browsers; not bare Node). */
export const webRtcAvailable = (): boolean => typeof RTCPeerConnection !== 'undefined';

export class WebRTCTransport implements CosignTransport {
	readonly name = 'WebRTC (peer-to-peer)';
	private pc: RTCPeerConnection;
	private dc: RTCDataChannel | null = null;
	private inbox = new Map<string, string[]>();
	private relayUrl: string;
	private sessionId: string;
	private myRole: string;
	private peerRole: string;
	private ready: Promise<void>;
	private resolveReady!: () => void;
	private closed = false;
	private signalPollTimer: ReturnType<typeof setInterval> | null = null;
	private iceCandidateQueue: RTCIceCandidateInit[] = [];
	private remoteDescSet = false;
	private signalBackoff = new RateLimitBackoff();
	/** Invoked when the data channel opens (UI dismisses fallback hints). */
	private onOpen?: () => void;

	constructor(sessionId: string, relayUrl: string, myRole: string, opts?: { onOpen?: () => void }) {
		this.sessionId = sessionId;
		this.relayUrl = relayUrl.replace(/\/+$/, '');
		this.myRole = myRole;
		this.peerRole = myRole === 'init' ? 'cosign' : 'init';
		this.onOpen = opts?.onOpen;

		this.ready = new Promise<void>((resolve) => {
			this.resolveReady = resolve;
		});
		this.pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

		this.pc.onicecandidate = (ev) => {
			if (ev.candidate) {
				void this.postSignal({ type: 'candidate', candidate: ev.candidate.toJSON() });
			}
		};

		if (myRole === 'init') {
			this.dc = this.pc.createDataChannel('mpc', { ordered: true });
			this.setupDataChannel(this.dc);
			void this.startOffer();
		} else {
			this.pc.ondatachannel = (ev) => {
				this.dc = ev.channel;
				this.setupDataChannel(this.dc);
			};
			this.pollSignals();
		}
	}

	private setupDataChannel(dc: RTCDataChannel): void {
		dc.onopen = () => {
			this.resolveReady();
			if (this.signalPollTimer) {
				clearInterval(this.signalPollTimer);
				this.signalPollTimer = null;
			}
			try {
				this.onOpen?.();
			} catch {
				/* listener errors must not break the channel */
			}
		};
		dc.onmessage = (ev) => {
			try {
				const { to, body } = JSON.parse(String(ev.data)) as { to?: string; body?: string };
				if (to && body) {
					const queue = this.inbox.get(to) ?? [];
					queue.push(body);
					this.inbox.set(to, queue);
				}
			} catch {
				/* skip malformed */
			}
		};
		dc.onclose = () => {
			this.closed = true;
		};
		dc.onerror = (err) => {
			console.warn(`[WebRTC] data channel error (role=${this.myRole}):`, err);
		};
	}

	private async startOffer(): Promise<void> {
		const offer = await this.pc.createOffer();
		await this.pc.setLocalDescription(offer);
		await this.postSignal({ type: 'offer', sdp: offer.sdp });
		this.pollSignals();
	}

	private async postSignal(envelope: SignalEnvelope): Promise<void> {
		const url = `${this.relayUrl}/message/${this.sessionId}`;
		const body = JSON.stringify({
			session_id: this.sessionId,
			from: `signal-${this.myRole}`,
			to: [`signal-${this.peerRole}`],
			body: JSON.stringify(envelope),
		});
		try {
			await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
		} catch (err) {
			console.warn('[WebRTC] signal post failed:', (err as Error)?.message);
		}
	}

	private pollSignals(): void {
		if (this.signalPollTimer) return;
		this.signalPollTimer = setInterval(() => void this.fetchSignals(), SIGNAL_POLL_MS);
		void this.fetchSignals();
	}

	private async fetchSignals(): Promise<void> {
		if (this.closed) {
			if (this.signalPollTimer) {
				clearInterval(this.signalPollTimer);
				this.signalPollTimer = null;
			}
			return;
		}
		// Honour any active 429 cooldown — at 800ms the signal poller trips
		// gentle relay rate limits whenever WebRTC never establishes.
		if (this.signalBackoff.delayBeforeNext() > 0) return;
		const url = `${this.relayUrl}/message/${this.sessionId}/signal-${this.myRole}`;
		try {
			const resp = await fetch(url, { method: 'GET' });
			if (resp.status === 429) {
				this.signalBackoff.noteRateLimited(parseRetryAfterSeconds(resp.headers.get('Retry-After')));
				console.warn(
					`[WebRTC] signal poll 429 — backing off for ${this.signalBackoff.delayBeforeNext()}ms`,
				);
				return;
			}
			if (!resp.ok) return;
			this.signalBackoff.noteOk();
			const messages = (await resp.json()) as string[];
			for (const raw of messages) {
				await this.handleSignal(JSON.parse(raw) as SignalEnvelope);
			}
		} catch {
			/* network error — retry next tick */
		}
	}

	private async handleSignal(sig: SignalEnvelope): Promise<void> {
		if (sig.type === 'offer' && this.myRole !== 'init') {
			await this.pc.setRemoteDescription({ type: 'offer', sdp: sig.sdp });
			this.remoteDescSet = true;
			for (const c of this.iceCandidateQueue) {
				await this.pc.addIceCandidate(c);
			}
			this.iceCandidateQueue = [];
			const answer = await this.pc.createAnswer();
			await this.pc.setLocalDescription(answer);
			await this.postSignal({ type: 'answer', sdp: answer.sdp });
		} else if (sig.type === 'answer' && this.myRole === 'init') {
			await this.pc.setRemoteDescription({ type: 'answer', sdp: sig.sdp });
			this.remoteDescSet = true;
			for (const c of this.iceCandidateQueue) {
				await this.pc.addIceCandidate(c);
			}
			this.iceCandidateQueue = [];
		} else if (sig.type === 'candidate' && sig.candidate) {
			if (this.remoteDescSet) {
				await this.pc.addIceCandidate(sig.candidate);
			} else {
				this.iceCandidateQueue.push(sig.candidate);
			}
		}
	}

	/** True once the data channel is open. */
	isOpen(): boolean {
		return !!this.dc && this.dc.readyState === 'open';
	}

	/** Wait for the data channel to open (or reject after `timeoutMs`). */
	async waitReady(timeoutMs = 20_000): Promise<void> {
		if (this.isOpen()) return;
		const timeout = new Promise<never>((_, reject) =>
			setTimeout(() => reject(new Error('WebRTC data channel not ready within timeout')), timeoutMs),
		);
		await Promise.race([this.ready, timeout]);
	}

	async send(from: string, to: string, encryptedBody: string): Promise<void> {
		// Fail-fast: never block on the channel opening, so this transport is
		// safe inside MultiTransport — the HTTP relay sibling still delivers.
		if (!this.dc || this.dc.readyState !== 'open') {
			return;
		}
		try {
			this.dc.send(JSON.stringify({ from, to, body: encryptedBody }));
		} catch (err) {
			console.warn('[WebRTC] send failed:', (err as Error)?.message);
		}
	}

	async receive(myRole: string): Promise<string[]> {
		const queue = this.inbox.get(myRole) ?? [];
		if (queue.length === 0) return [];
		this.inbox.set(myRole, []);
		return queue;
	}

	close(): void {
		this.closed = true;
		if (this.signalPollTimer) {
			clearInterval(this.signalPollTimer);
			this.signalPollTimer = null;
		}
		if (this.dc) {
			try {
				this.dc.close();
			} catch {
				/* already closed */
			}
		}
		try {
			this.pc.close();
		} catch {
			/* already closed */
		}
	}
}

// ── Factory ──────────────────────────────────────────────────────────

export function createTransport(
	type: TransportType,
	sessionId: string,
	relayUrl?: string,
	manualCallbacks?: ManualTransportCallbacks,
	myRole?: string,
): CosignTransport {
	switch (type) {
		case 'broadcastchannel':
			return new BroadcastChannelTransport(sessionId);
		case 'relay':
			if (!relayUrl) throw new Error('Relay transport requires a relay URL.');
			return new HttpRelayTransport(relayUrl, sessionId);
		case 'manual':
		case 'qr':
			if (!manualCallbacks) throw new Error('ManualTransport requires callbacks');
			return new ManualTransport(manualCallbacks);
		case 'webrtc':
			if (!relayUrl) throw new Error('WebRTC transport requires a relay URL for signalling.');
			return new WebRTCTransport(sessionId, relayUrl, myRole ?? 'init');
		default:
			throw new Error(`Unknown transport: ${String(type)}`);
	}
}

/**
 * The standard transport stack for a participant (all used in parallel):
 *
 *   1. BroadcastChannel — same-origin same-device (instant)
 *   2. WebRTC — peer-to-peer data channel (low latency once open)
 *   3. HTTP relay — the always-works server-side queue
 *
 * WebRTC.send is fail-fast so it is safe beside the relay; the relay is the
 * delivery fabric while WebRTC opportunistically short-circuits. Where
 * RTCPeerConnection does not exist (headless Node) the stack degrades to
 * BroadcastChannel + relay.
 */
export function createDefaultTransports(
	sessionId: string,
	relayUrl?: string,
	myRole?: string,
	opts?: { onWebRtcOpen?: () => void },
): CosignTransport {
	const bc = new BroadcastChannelTransport(sessionId);
	if (!relayUrl) return bc;

	const relay = new HttpRelayTransport(relayUrl, sessionId);
	// myRole is required for WebRTC (offer/answer differ for init vs cosign).
	if (!myRole || !webRtcAvailable()) return new MultiTransport([bc, relay]);

	const webrtc = new WebRTCTransport(sessionId, relayUrl, myRole, { onOpen: opts?.onWebRtcOpen });
	return new MultiTransport([bc, webrtc, relay]);
}
