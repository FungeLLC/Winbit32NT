/**
 * @fileoverview Tiny hex helpers — pure, dependency-free, environment-agnostic
 * (no Node `Buffer`). Shared by the phrase and Shamir modules.
 */

/** Strip an optional `0x`/`0X` prefix. */
export const stripHexPrefix = (hex: string): string =>
	hex.startsWith('0x') || hex.startsWith('0X') ? hex.slice(2) : hex;

/** True when `hex` is non-empty, even-length and all hex digits (after `0x`). */
export const isHex = (hex: string): boolean => {
	const clean = stripHexPrefix(hex);
	return clean.length > 0 && clean.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(clean);
};

/** Decode hex (optionally `0x`-prefixed) to bytes. Throws on malformed input. */
export const hexToBytes = (hex: string): Uint8Array => {
	const clean = stripHexPrefix(hex);
	if (!isHex(clean)) throw new Error('Expected non-empty, even-length hexadecimal');
	const bytes = new Uint8Array(clean.length / 2);
	for (let i = 0; i < bytes.length; i += 1) {
		bytes[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
	}
	return bytes;
};

/** Encode bytes to a lower-case hex string (no `0x`). */
export const bytesToHex = (bytes: Uint8Array): string => {
	let out = '';
	for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
	return out;
};
