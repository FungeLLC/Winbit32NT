/**
 * Coverage for `.wult` vault-share unwrap (byte-compatible with wallet-kit).
 */

import { describe, expect, it } from 'vitest';

import {
	__test_internals,
	isWrappedVault,
	summariseVaultShare,
	unwrapVaultShare,
	VAULT_V2_TYPE,
} from '../vaultShare.js';

const plainWult = JSON.stringify({
	type: VAULT_V2_TYPE,
	version: 2,
	vaultData: 'c2RrLXZhdWx0',
	encrypted: false,
	crossChainIdentity: { hexChainCode: 'aa'.repeat(32), publicKeyEcdsa: 'bb'.repeat(33) },
	frost: { orchard: { id: 'orchard-test', round: 1 } },
});

describe('isWrappedVault / unwrapVaultShare', () => {
	it('sniffs a v2 wrapper', () => {
		expect(isWrappedVault(plainWult)).toBe(true);
		expect(isWrappedVault('not json')).toBe(false);
		expect(isWrappedVault('{"type":"other"}')).toBe(false);
	});

	it('loads a plain .wult and summarises without key material', async () => {
		const share = await unwrapVaultShare(plainWult);
		expect(share.encrypted).toBe(false);
		expect(share.orchardFrost).toEqual({ id: 'orchard-test', round: 1 });
		expect(share.crossChainIdentity?.publicKeyEcdsa).toMatch(/^bb/);
		const summary = summariseVaultShare(share);
		expect(summary.hasOrchardFrost).toBe(true);
		expect(summary.identityHint).toMatch(/^bbbbbbbb…/);
		expect(JSON.stringify(summary)).not.toContain(share.sdkVaultString);
	});

	it('requires a password for encrypted shares and rejects a wrong one', async () => {
		const orchardJson = JSON.stringify({ id: 'enc' });
		const blob = await __test_internals.frostEncrypt(orchardJson, 'secret');
		const body = JSON.stringify({
			type: VAULT_V2_TYPE,
			version: 2,
			vaultData: 'x',
			encrypted: true,
			frost: { orchard: blob },
		});
		await expect(unwrapVaultShare(body)).rejects.toThrow(/password-protected/);
		await expect(unwrapVaultShare(body, 'wrong')).rejects.toThrow(/Incorrect password/);
		const share = await unwrapVaultShare(body, 'secret');
		expect(share.orchardFrost).toEqual({ id: 'enc' });
	});

	it('rejects non-wult content with a clear message', async () => {
		await expect(unwrapVaultShare('{"type":"nope"}')).rejects.toThrow(/Not a Winbit32/);
	});
});
