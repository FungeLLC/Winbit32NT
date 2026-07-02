/**
 * @fileoverview The WB32COSIGN message envelope — how control messages travel
 * over any transport. Wire-compatible with the original WINBIT32
 * `cosignerRelay.ts`, so envelopes sealed here open in the deployed cosigner
 * and vice versa.
 *
 * Wire format v2 (current):
 *
 *     base64( AES-256-GCM( deflate-raw( [tag_byte][payload_bytes] ) ) )
 *
 * where the AES-GCM blob is `iv(12) || ciphertext` and the tag byte is
 * `0x01` for raw MPC binary (the `mpc` message's body without inner base64 —
 * this roughly halves QR payload sizes) or `0x00` for JSON control messages.
 *
 * v1 (legacy) was `base64( AES-GCM( utf8(JSON) ) )`; the opener tries v2
 * first and falls back to v1 so old peers stay compatible.
 */

import { fromBase64, hexToBytes, toBase64 } from './bytes.js';

// ── Control messages ─────────────────────────────────────────────────

/** Cosigner → initiator: I hold a share for this key; joining. */
export interface JoinMsg {
	type: 'join';
	partyId: string;
	keyId: string;
}
/** One MPC round message; `body` is base64 of the raw MPC bytes. */
export interface MpcMsg {
	type: 'mpc';
	body: string;
}
/** Terminal: the session is complete — stop polling. */
export interface DoneMsg {
	type: 'done';
}
/** Keep-alive: another protocol run follows on the same session. */
export interface ContinueMsg {
	type: 'continue';
}
/** Cosigner → initiator: setup parsed, safe to start MPC rounds. */
export interface SetupAckMsg {
	type: 'setup-ack';
}
export interface ErrorMsg {
	type: 'error';
	message: string;
}

/**
 * Any control message. The protocol grows message types per ceremony
 * (setup / DKG hand-offs / FROST rounds…), so the codec treats everything
 * except `mpc` as opaque JSON keyed by `type` — the named interfaces above
 * are the transport-generic ones every ceremony shares.
 */
export type ControlMsg = { type: string } & Record<string, unknown>;

// ── AES-256-GCM ──────────────────────────────────────────────────────

/** Import the session key (64 hex chars) for envelope crypto. */
export const importEncKey = async (hexKey: string): Promise<CryptoKey> =>
	crypto.subtle.importKey('raw', hexToBytes(hexKey) as BufferSource, 'AES-GCM', false, [
		'encrypt',
		'decrypt',
	]);

const encryptBytes = async (key: CryptoKey, plainBytes: Uint8Array): Promise<Uint8Array> => {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const cipherBuf = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv },
		key,
		plainBytes as BufferSource,
	);
	const combined = new Uint8Array(iv.length + cipherBuf.byteLength);
	combined.set(iv);
	combined.set(new Uint8Array(cipherBuf), iv.length);
	return combined;
};

const decryptBytes = async (key: CryptoKey, combined: Uint8Array): Promise<Uint8Array> => {
	const iv = combined.slice(0, 12);
	const ciphertext = combined.slice(12);
	const plainBuf = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv },
		key,
		ciphertext as BufferSource,
	);
	return new Uint8Array(plainBuf);
};

// ── deflate-raw ──────────────────────────────────────────────────────

const deflateBytes = async (input: Uint8Array): Promise<Uint8Array> => {
	const stream = new Blob([input as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
	return new Uint8Array(await new Response(stream).arrayBuffer());
};

const inflateBytes = async (input: Uint8Array): Promise<Uint8Array> => {
	const stream = new Blob([input as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
	return new Uint8Array(await new Response(stream).arrayBuffer());
};

// ── [tag][payload] framing ───────────────────────────────────────────

const MSG_TAG_JSON = 0x00;
const MSG_TAG_MPC_BINARY = 0x01;

const encodeControlMsg = (msg: ControlMsg): Uint8Array => {
	if (msg.type === 'mpc') {
		const body = fromBase64(String(msg.body ?? ''));
		const out = new Uint8Array(1 + body.length);
		out[0] = MSG_TAG_MPC_BINARY;
		out.set(body, 1);
		return out;
	}
	const json = new TextEncoder().encode(JSON.stringify(msg));
	const out = new Uint8Array(1 + json.length);
	out[0] = MSG_TAG_JSON;
	out.set(json, 1);
	return out;
};

const decodeControlMsg = (bytes: Uint8Array): ControlMsg => {
	if (bytes[0] === MSG_TAG_MPC_BINARY) {
		return { type: 'mpc', body: toBase64(bytes.slice(1)) };
	}
	return JSON.parse(new TextDecoder().decode(bytes.slice(1))) as ControlMsg;
};

// ── Seal / open ──────────────────────────────────────────────────────

/** Seal a control message into a v2 wire envelope (base64 string). */
export const sealControlMessage = async (key: CryptoKey, msg: ControlMsg): Promise<string> => {
	const raw = encodeControlMsg(msg);
	const compressed = await deflateBytes(raw);
	const encrypted = await encryptBytes(key, compressed);
	return toBase64(encrypted);
};

/**
 * Open one wire envelope: v2 first, then the v1 JSON-text fallback.
 * Throws when the payload decodes under neither format (wrong key, garbage).
 */
export const openControlMessage = async (key: CryptoKey, encoded: string): Promise<ControlMsg> => {
	try {
		const combined = fromBase64(encoded);
		const decrypted = await decryptBytes(key, combined);
		const decompressed = await inflateBytes(decrypted);
		return decodeControlMsg(decompressed);
	} catch (v2Err) {
		try {
			const plainBytes = await decryptBytes(key, fromBase64(encoded));
			return JSON.parse(new TextDecoder().decode(plainBytes)) as ControlMsg;
		} catch (v1Err) {
			throw new Error(
				`Undecodable cosign envelope (${encoded.length} chars). v2: ${(v2Err as Error)?.message}; v1: ${(v1Err as Error)?.message}`,
			);
		}
	}
};

// ── Transport-level send/receive ─────────────────────────────────────

import type { CosignTransport } from './transports.js';

/** Seal `msg` and hand it to the transport addressed `fromRole → toRole`. */
export const sendControlMessage = async (
	transport: CosignTransport,
	fromRole: string,
	toRole: string,
	key: CryptoKey,
	msg: ControlMsg,
): Promise<void> => {
	await transport.send(fromRole, toRole, await sealControlMessage(key, msg));
};

/**
 * Drain the transport inbox for `myRole` and open every envelope.
 * Undecodable messages are dropped with a warning (a stray peer or stale
 * session must not kill the polling loop) — same policy as the original.
 */
export const receiveControlMessages = async (
	transport: CosignTransport,
	myRole: string,
	key: CryptoKey,
): Promise<ControlMsg[]> => {
	const messages = await transport.receive(myRole);
	const results: ControlMsg[] = [];
	for (const encoded of messages) {
		try {
			results.push(await openControlMessage(key, encoded));
		} catch (err) {
			console.warn(`[cosign-core] Dropped undecodable message for role=${myRole}:`, (err as Error).message);
		}
	}
	return results;
};
