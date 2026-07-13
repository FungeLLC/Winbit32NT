/**
 * Coverage for vault slots + ceremony scaffolding (pending_wasm).
 */

import { describe, expect, it, beforeEach } from 'vitest';

import {
	__resetCeremonySlots,
	abortCeremony,
	ceremonyStatus,
	loadVaultIntoSlot,
	startCeremony,
	vaultStatus,
} from '../ceremony.js';
import { createCosignSession } from '../session.js';
import { VAULT_V2_TYPE } from '../vaultShare.js';

const plainWult = JSON.stringify({
	type: VAULT_V2_TYPE,
	version: 2,
	vaultData: 'c2Rr',
	encrypted: false,
	frost: { orchard: { id: 'o' } },
});

beforeEach(() => {
	__resetCeremonySlots();
});

describe('vault slots + ceremony', () => {
	it('loads a vault and reports status', async () => {
		const { vaultId, summary } = await loadVaultIntoSlot(plainWult);
		expect(summary.hasOrchardFrost).toBe(true);
		expect(vaultStatus(vaultId).vaultId).toBe(vaultId);
		expect(vaultStatus().vaultId).toBe(vaultId);
	});

	it('starts a ceremony in pending_wasm and aborts it', async () => {
		const { vaultId } = await loadVaultIntoSlot(plainWult);
		const { qrPayload } = createCosignSession('https://cosign.winbit32.com');
		const started = startCeremony({ vaultId, invitePayload: qrPayload });
		expect(started.status).toBe('pending_wasm');
		expect(ceremonyStatus(started.ceremonyId).session.sessionId).toBeTruthy();
		const aborted = abortCeremony(started.ceremonyId);
		expect(aborted.status).toBe('aborted');
	});

	it('rejects start without a vault or with a bad invite', async () => {
		expect(() => startCeremony({ vaultId: 'missing', invitePayload: 'WB32COSIGN:1:a:b:c' })).toThrow(
			/Unknown vaultId/,
		);
		const { vaultId } = await loadVaultIntoSlot(plainWult);
		expect(() => startCeremony({ vaultId, invitePayload: 'not-an-invite' })).toThrow(/WB32COSIGN/);
	});
});
