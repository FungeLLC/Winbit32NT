/**
 * Coverage for the payload extractor/classifier — the regression cases
 * mirror the shapes WB32 invitations take in the wild (bare QR scans,
 * multi-line `.txt` exports with comment headers, rubbish), ported from the
 * original WINBIT32 `cosignPayload.test.ts` so the NT core provably matches
 * the deployed behaviour, plus classification cases for every family.
 */

import { describe, expect, it } from 'vitest';

import { classifyCosignPayload, extractCosignPayload, matchesCosignPrefix } from '../payload.js';

describe('extractCosignPayload', () => {
	it('returns null for empty / whitespace-only input', () => {
		expect(extractCosignPayload('')).toBeNull();
		expect(extractCosignPayload('   ')).toBeNull();
		expect(extractCosignPayload('\n\n\t')).toBeNull();
	});

	it('returns null when handed a non-string', () => {
		expect(extractCosignPayload(undefined)).toBeNull();
		expect(extractCosignPayload(null)).toBeNull();
		expect(extractCosignPayload(42)).toBeNull();
		expect(extractCosignPayload({})).toBeNull();
	});

	it('passes through a bare WB32XMR payload', () => {
		const payload = 'WB32XMR:1:abc-123:deadbeef:https://relay.example';
		expect(extractCosignPayload(payload)).toBe(payload);
	});

	it('passes through bare WB32COSIGN / WB32DKG / vultisig URLs', () => {
		expect(extractCosignPayload('WB32COSIGN:1:foo:bar')).toBe('WB32COSIGN:1:foo:bar');
		expect(extractCosignPayload('WB32DKG:1:foo:bar')).toBe('WB32DKG:1:foo:bar');
		expect(extractCosignPayload('vultisig://signtransaction?session=abc')).toBe(
			'vultisig://signtransaction?session=abc',
		);
	});

	it('strips leading comment header from older .txt exports', () => {
		const body = [
			'# Cosigner: paste the line below into Cosigner→Paste',
			'#',
			'WB32XMR:1:sess-uuid:deadbeef:https://cosign.winbit32.com',
		].join('\n');
		expect(extractCosignPayload(body)).toBe(
			'WB32XMR:1:sess-uuid:deadbeef:https://cosign.winbit32.com',
		);
	});

	it('ignores empty lines between comments and payload', () => {
		const body = '\n\n# header\n\nWB32XMR:1:sess:enc:relay\n\n';
		expect(extractCosignPayload(body)).toBe('WB32XMR:1:sess:enc:relay');
	});

	it('returns the trimmed body unchanged when no prefix is found', () => {
		const body = '# only comments\n# nothing useful here';
		expect(extractCosignPayload(body)).toBe(body.trim());
	});

	it('does not pick comment-prefixed Vultisig URLs (commented-out lines stay ignored)', () => {
		const body = [
			'# vultisig://signtransaction?session=should-be-ignored',
			'WB32XMR:1:real:payload:relay',
		].join('\n');
		expect(extractCosignPayload(body)).toBe('WB32XMR:1:real:payload:relay');
	});

	it('returns the first recognised line when multiple are present', () => {
		const body = ['WB32COSIGN:1:first:line', 'WB32XMR:1:second:line'].join('\n');
		expect(extractCosignPayload(body)).toBe('WB32COSIGN:1:first:line');
	});

	it('trims surrounding whitespace from the recognised line', () => {
		expect(extractCosignPayload('   WB32XMR:1:sess:enc:relay   ')).toBe(
			'WB32XMR:1:sess:enc:relay',
		);
	});

	it('recognises WB32MDKG payloads at the prefix branch', () => {
		const payload = 'WB32MDKG:1:sess:enc:relay';
		expect(extractCosignPayload(payload)).toBe(payload);
		expect(extractCosignPayload(`# header\n${payload}`)).toBe(payload);
	});

	it('unwraps companion deep links to the bare wire payload', () => {
		const payload = 'WB32COSIGN:1:sess:enc:https://cosign.winbit32.com';
		expect(extractCosignPayload(`https://winbit32.com/cosign.html#${payload}`)).toBe(payload);
		expect(extractCosignPayload(`https://winbit32.com/cosign.html?skin=purse#${payload}`))
			.toBe(payload);
		// Vultisig links carry their session in query params — untouched.
		const vultisig = 'https://vultisig.com?type=SignTransaction&vault=x';
		expect(extractCosignPayload(vultisig)).toBe(vultisig);
	});
});

describe('matchesCosignPrefix', () => {
	it('accepts every known payload prefix', () => {
		expect(matchesCosignPrefix('WB32COSIGN:1:a:b')).toBe(true);
		expect(matchesCosignPrefix('WB32DKG:1:a:b')).toBe(true);
		expect(matchesCosignPrefix('WB32MDKG:1:a:b')).toBe(true);
		expect(matchesCosignPrefix('WB32XMR:1:a:b')).toBe(true);
		expect(matchesCosignPrefix('vultisig://signtransaction?session=x')).toBe(true);
		expect(matchesCosignPrefix('  WB32COSIGN:padded  ')).toBe(true);
	});

	it('rejects desktop hash routes and rubbish (deep-link guard)', () => {
		expect(matchesCosignPrefix('cosign.exe')).toBe(false);
		expect(matchesCosignPrefix('#cosign.exe~eyJ9')).toBe(false);
		expect(matchesCosignPrefix('just some text')).toBe(false);
		expect(matchesCosignPrefix('')).toBe(false);
		expect(matchesCosignPrefix(undefined)).toBe(false);
		expect(matchesCosignPrefix(null)).toBe(false);
	});
});

describe('classifyCosignPayload', () => {
	it('maps each prefix to its family', () => {
		expect(classifyCosignPayload('WB32COSIGN:1:a:b')).toBe('wb32cosign');
		expect(classifyCosignPayload('WB32DKG:1:a:b')).toBe('wb32dkg');
		expect(classifyCosignPayload('WB32MDKG:1:a:b')).toBe('wb32mdkg');
		expect(classifyCosignPayload('WB32XMR:1:a:b')).toBe('wb32xmr');
		expect(classifyCosignPayload('vultisig://signtransaction?session=x')).toBe('vultisig');
		expect(classifyCosignPayload('https://winbit32.com/cosign.html#x')).toBe('url');
		expect(classifyCosignPayload('rubbish')).toBe('unknown');
	});

	it('is case-insensitive and whitespace-tolerant like the prefix regex', () => {
		expect(classifyCosignPayload('  wb32cosign:1:a:b  ')).toBe('wb32cosign');
	});
});
