/// <reference path="./shamirs-secret-sharing.d.ts" />
/**
 * @fileoverview Shamir secret sharing over a hex secret — split & combine.
 * A faithful port of the live winbit32MCP utility tools, using the very same
 * `shamirs-secret-sharing` library (GF(2^8)), so shares are byte-compatible
 * with the deployed `winbit32_shamir_split` / `winbit32_shamir_combine`.
 *
 * The library is pure JS (its own `Buffer`, a `crypto.getRandomValues` CSPRNG),
 * so this runs identically in the browser and in Node. Local and keyless.
 *
 * The triple-slash reference above pulls in the ambient module types wherever
 * this file is compiled (the package's own `tsc -b` and the demo's transitive
 * `tsc --noEmit`, which resolves us to source).
 */

import { combine, split } from 'shamirs-secret-sharing';

import { bytesToHex, hexToBytes, isHex, stripHexPrefix } from './hex.js';

/** Library ceiling: shares/threshold live in a single GF(2^8) byte. */
export const MAX_SHARES = 255;

/** The result of {@link splitSecretHex}. */
export interface ShamirSplit {
	shares: string[];
	threshold: number;
	shareCount: number;
}

/**
 * Split a hex secret into `shares` shares, any `threshold` of which reconstruct
 * it. Shares are returned hex-encoded. Throws on invalid arguments.
 */
export const splitSecretHex = (secretHex: string, shares: number, threshold: number): ShamirSplit => {
	if (!isHex(secretHex)) {
		throw new Error('secretHex must be non-empty, even-length hexadecimal');
	}
	if (!Number.isInteger(shares) || shares < 2 || shares > MAX_SHARES) {
		throw new Error(`shares must be an integer between 2 and ${MAX_SHARES}`);
	}
	if (!Number.isInteger(threshold) || threshold < 2 || threshold > shares) {
		throw new Error('threshold must be an integer between 2 and shares');
	}
	const parts = split(hexToBytes(secretHex), { shares, threshold });
	return {
		shares: parts.map((part) => bytesToHex(Uint8Array.from(part))),
		threshold,
		shareCount: shares,
	};
};

/** The result of {@link combineSecretShares}. */
export interface ShamirCombine {
	secretHex: string;
}

/**
 * Reconstruct a secret from two or more hex shares produced by
 * {@link splitSecretHex}. Throws when fewer than two valid shares are given.
 */
export const combineSecretShares = (shares: string[]): ShamirCombine => {
	if (!Array.isArray(shares) || shares.length < 2) {
		throw new Error('Provide at least two shares');
	}
	const bytes = shares.map((share) => {
		if (!isHex(share)) throw new Error(`Invalid share (expected hex): ${share}`);
		return hexToBytes(share);
	});
	const secret = combine(bytes);
	return { secretHex: bytesToHex(Uint8Array.from(secret)) };
};

/**
 * Parse a free-text blob of shares (separated by commas, whitespace or new
 * lines) into a clean hex-string array — the bridge for the flat-string
 * `shamir_combine` command param (the bus has no array type in v1).
 */
export const parseShares = (sharesText: string): string[] =>
	String(sharesText ?? '')
		.split(/[\s,]+/)
		.map((share) => stripHexPrefix(share.trim()))
		.filter(Boolean);
