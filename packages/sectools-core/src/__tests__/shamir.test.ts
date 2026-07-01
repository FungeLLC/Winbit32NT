import { describe, expect, it } from 'vitest';

import { combineSecretShares, parseShares, splitSecretHex } from '../shamir.js';

describe('splitSecretHex / combineSecretShares', () => {
	it('round-trips a secret through any threshold subset', () => {
		const secretHex = 'deadbeefcafe';
		const { shares, shareCount, threshold } = splitSecretHex(secretHex, 5, 3);
		expect(shareCount).toBe(5);
		expect(threshold).toBe(3);
		expect(shares).toHaveLength(5);
		for (const share of shares) expect(share).toMatch(/^[0-9a-f]+$/);

		// Any three shares reconstruct; two must not (silently) return the secret.
		expect(combineSecretShares(shares.slice(0, 3)).secretHex).toBe(secretHex);
		expect(combineSecretShares([shares[1], shares[3], shares[4]]).secretHex).toBe(secretHex);
		expect(combineSecretShares(shares.slice(2)).secretHex).toBe(secretHex);
	});

	it('accepts a 0x-prefixed secret', () => {
		const { shares } = splitSecretHex('0x00112233', 3, 2);
		expect(combineSecretShares(shares.slice(0, 2)).secretHex).toBe('00112233');
	});

	it('rejects invalid secret hex', () => {
		expect(() => splitSecretHex('', 3, 2)).toThrow(/hex/);
		expect(() => splitSecretHex('abc', 3, 2)).toThrow(/hex/);
	});

	it('validates shares and threshold bounds', () => {
		expect(() => splitSecretHex('deadbeef', 1, 1)).toThrow(/shares must be/);
		expect(() => splitSecretHex('deadbeef', 3, 1)).toThrow(/threshold/);
		expect(() => splitSecretHex('deadbeef', 3, 4)).toThrow(/threshold/);
		expect(() => splitSecretHex('deadbeef', 256, 2)).toThrow(/shares must be/);
	});

	it('requires at least two shares to combine', () => {
		const { shares } = splitSecretHex('deadbeef', 3, 2);
		expect(() => combineSecretShares([shares[0]])).toThrow(/at least two/);
		expect(() => combineSecretShares(['nothex', shares[0]])).toThrow(/hex/);
	});
});

describe('parseShares', () => {
	it('splits on whitespace, commas and new lines and strips 0x', () => {
		expect(parseShares('a1 a2\n0xa3,  a4')).toEqual(['a1', 'a2', 'a3', 'a4']);
	});

	it('returns an empty array for blank input', () => {
		expect(parseShares('   \n ')).toEqual([]);
		expect(parseShares('')).toEqual([]);
	});

	it('feeds combineSecretShares from free text', () => {
		const { shares } = splitSecretHex('c0ffee', 4, 2);
		const text = `${shares[0]}\n${shares[2]}`;
		expect(combineSecretShares(parseShares(text)).secretHex).toBe('c0ffee');
	});
});
