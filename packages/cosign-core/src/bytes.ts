/**
 * @fileoverview Byte-string helpers shared by the session and envelope
 * modules: hex and base64 codecs that work identically in browsers and Node
 * (no `Buffer`), chunked so large MPC messages never overflow the argument
 * stack the way `String.fromCharCode(...bytes)` does.
 */

export const bytesToHex = (bytes: Uint8Array): string =>
	Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

export const hexToBytes = (hex: string): Uint8Array => {
	const clean = hex.trim();
	if (clean.length % 2 !== 0 || /[^0-9a-fA-F]/.test(clean)) {
		throw new Error('Invalid hex string');
	}
	const out = new Uint8Array(clean.length / 2);
	for (let i = 0; i < out.length; i++) {
		out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
	}
	return out;
};

const CHUNK = 0x8000;

export const toBase64 = (bytes: Uint8Array): string => {
	let binary = '';
	for (let i = 0; i < bytes.length; i += CHUNK) {
		binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
	}
	return btoa(binary);
};

export const fromBase64 = (b64: string): Uint8Array => {
	const binary = atob(b64);
	const out = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
	return out;
};
