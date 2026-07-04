/**
 * Coverage for the WB32COSIGN session codec. The QR wire format is the
 * compatibility contract with the deployed cosigner, so the round-trip and
 * rejection cases here are the guard-rail against accidental format drift.
 */

import { describe, expect, it } from 'vitest';

import {
	cosignDeepLink,
	createCosignSession,
	DEFAULT_COSIGN_APP_URL,
	DEFAULT_RELAY_URL,
	generateCosignQR,
	parseCosignQR,
} from '../session.js';
import { unwrapCosignUrl } from '../payload.js';

const HEX64 = /^[0-9a-f]{64}$/;

describe('generateCosignQR / parseCosignQR', () => {
	it('round-trips params with a relay URL (colons in the URL survive)', () => {
		const params = {
			sessionId: 'sess-uuid-1234',
			encKeyHex: 'ab'.repeat(32),
			relayUrl: 'https://cosign.winbit32.com:8443/relay',
		};
		const qr = generateCosignQR(params);
		expect(qr.startsWith('WB32COSIGN:1:')).toBe(true);
		expect(parseCosignQR(qr)).toEqual(params);
	});

	it('round-trips a local-only session (no relay)', () => {
		const params = { sessionId: 's', encKeyHex: 'ff'.repeat(32), relayUrl: '' };
		const qr = generateCosignQR(params);
		expect(qr.endsWith(`:${params.encKeyHex}`)).toBe(true);
		expect(parseCosignQR(qr)).toEqual(params);
	});

	it('rejects other families, wrong versions and truncated payloads', () => {
		expect(parseCosignQR('WB32XMR:1:sess:enc')).toBeNull();
		expect(parseCosignQR('vultisig://signtransaction?session=x')).toBeNull();
		expect(parseCosignQR('WB32COSIGN:2:sess:enc')).toBeNull();
		expect(parseCosignQR('WB32COSIGN:1:only-session')).toBeNull();
		expect(parseCosignQR('')).toBeNull();
	});
});

describe('createCosignSession', () => {
	it('mints a UUID session id and a 256-bit key, defaulting to no relay', () => {
		const { params, qrPayload } = createCosignSession();
		expect(params.sessionId).toMatch(/^[0-9a-f-]{36}$/);
		expect(params.encKeyHex).toMatch(HEX64);
		expect(params.relayUrl).toBe('');
		expect(parseCosignQR(qrPayload)).toEqual(params);
	});

	it('threads the relay URL through to the payload', () => {
		const { params, qrPayload } = createCosignSession(DEFAULT_RELAY_URL);
		expect(params.relayUrl).toBe(DEFAULT_RELAY_URL);
		expect(parseCosignQR(qrPayload)?.relayUrl).toBe(DEFAULT_RELAY_URL);
	});

	it('generates a fresh id and key every time', () => {
		const a = createCosignSession();
		const b = createCosignSession();
		expect(a.params.sessionId).not.toBe(b.params.sessionId);
		expect(a.params.encKeyHex).not.toBe(b.params.encKeyHex);
	});
});

describe('cosignDeepLink', () => {
	it('appends the payload as the hash of the hosted app URL', () => {
		const { qrPayload } = createCosignSession(DEFAULT_RELAY_URL);
		expect(cosignDeepLink(qrPayload)).toBe(`${DEFAULT_COSIGN_APP_URL}#${qrPayload}`);
	});

	it('accepts params directly and a custom app URL', () => {
		const params = { sessionId: 's', encKeyHex: 'aa'.repeat(32), relayUrl: '' };
		expect(cosignDeepLink(params, 'https://example.test/app.html')).toBe(
			`https://example.test/app.html#${generateCosignQR(params)}`,
		);
	});

	it('carries the purse skin as a query param before the hash', () => {
		const { qrPayload } = createCosignSession();
		expect(cosignDeepLink(qrPayload, DEFAULT_COSIGN_APP_URL, 'purse')).toBe(
			`${DEFAULT_COSIGN_APP_URL}?skin=purse#${qrPayload}`,
		);
	});
});

describe('URL-wrapped payloads (deep-link round trip)', () => {
	it('parseCosignQR accepts the deep-link form, with or without a skin', () => {
		const { params, qrPayload } = createCosignSession(DEFAULT_RELAY_URL);
		expect(parseCosignQR(cosignDeepLink(qrPayload))).toEqual(params);
		expect(parseCosignQR(cosignDeepLink(qrPayload, DEFAULT_COSIGN_APP_URL, 'purse')))
			.toEqual(params);
	});

	it('unwrapCosignUrl recovers the bare payload and handles URI encoding', () => {
		const { qrPayload } = createCosignSession();
		expect(unwrapCosignUrl(`${DEFAULT_COSIGN_APP_URL}#${qrPayload}`)).toBe(qrPayload);
		expect(unwrapCosignUrl(`${DEFAULT_COSIGN_APP_URL}#${encodeURIComponent(qrPayload)}`))
			.toBe(qrPayload);
		expect(unwrapCosignUrl(qrPayload)).toBe(qrPayload);
	});

	it('leaves non-WB32COSIGN URLs untouched', () => {
		const vultisig = 'https://vultisig.com?type=SignTransaction&vault=x';
		expect(unwrapCosignUrl(vultisig)).toBe(vultisig);
		expect(parseCosignQR(vultisig)).toBeNull();
		expect(parseCosignQR('https://example.com/#unrelated')).toBeNull();
	});
});
