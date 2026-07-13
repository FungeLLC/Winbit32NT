/**
 * @fileoverview Process-local Cosigner vault + ceremony slots for headless
 * MCP and the desktop UI. Holds LoadedVaultShare material in memory only
 * (never written to disk). Ceremony start validates inputs and parks a job
 * until Orchard FROST WASM / wallet-kit initiator is wired in NT.
 */

import { createCosignSession, parseCosignQR, type CosignSessionParams } from './session.js';
import {
	summariseVaultShare,
	unwrapVaultShare,
	type LoadedVaultShare,
	type VaultShareSummary,
} from './vaultShare.js';

export type CeremonyStatus = 'pending_wasm' | 'aborted' | 'error';

export interface CeremonyRecord {
	ceremonyId: string;
	vaultId: string;
	session: CosignSessionParams;
	status: CeremonyStatus;
	message: string;
	createdAt: number;
}

const vaults = new Map<string, LoadedVaultShare>();
const ceremonies = new Map<string, CeremonyRecord>();

const newId = (prefix: string): string => {
	if (typeof globalThis.crypto?.randomUUID === 'function') {
		return `${prefix}_${globalThis.crypto.randomUUID()}`;
	}
	return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
};

/** Load a `.wult` share into the process vault slot map. */
export const loadVaultIntoSlot = async (
	content: string,
	password?: string,
): Promise<{ vaultId: string; summary: VaultShareSummary }> => {
	const share = await unwrapVaultShare(content, password);
	const vaultId = newId('vault');
	vaults.set(vaultId, share);
	return { vaultId, summary: summariseVaultShare(share) };
};

/** Look up a loaded vault summary (no key material). */
export const vaultStatus = (vaultId?: string): VaultShareSummary & { vaultId: string } => {
	if (!vaultId) {
		const last = [...vaults.keys()].at(-1);
		if (!last) throw new Error('No vault loaded. Call cosign_vault_load first.');
		vaultId = last;
	}
	const share = vaults.get(vaultId);
	if (!share) throw new Error(`Unknown vaultId "${vaultId}".`);
	return { vaultId, ...summariseVaultShare(share) };
};

/** Drop a vault slot (or all if omitted). */
export const clearVaultSlot = (vaultId?: string): { cleared: number } => {
	if (vaultId) {
		const ok = vaults.delete(vaultId);
		return { cleared: ok ? 1 : 0 };
	}
	const n = vaults.size;
	vaults.clear();
	return { cleared: n };
};

/**
 * Start a co-sign ceremony job. Validates vault + invitation, then parks in
 * `pending_wasm` until the wallet-kit Orchard FROST initiator is mounted.
 */
export const startCeremony = (input: {
	vaultId: string;
	invitePayload: string;
}): CeremonyRecord => {
	const share = vaults.get(input.vaultId);
	if (!share) throw new Error(`Unknown vaultId "${input.vaultId}". Load a .wult share first.`);
	if (!share.orchardFrost && !share.sdkVaultString) {
		throw new Error('Loaded vault has no usable share material.');
	}

	const parsed = parseCosignQR(input.invitePayload.trim());
	if (!parsed) {
		throw new Error('invitePayload must be a WB32COSIGN:1:… invitation line.');
	}

	const ceremonyId = newId('cerm');
	const record: CeremonyRecord = {
		ceremonyId,
		vaultId: input.vaultId,
		session: parsed,
		status: 'pending_wasm',
		message:
			'Vault and session are ready. Orchard FROST / DKLS WASM ceremony is not yet mounted in NT — wire @winbit32/wallet-kit initiator next.',
		createdAt: Date.now(),
	};
	ceremonies.set(ceremonyId, record);
	return record;
};

/** Mint a local session and park a ceremony against it (initiator-side stub). */
export const startCeremonyWithNewSession = (input: {
	vaultId: string;
	relayUrl?: string;
}): CeremonyRecord & { qrPayload: string } => {
	const { params, qrPayload } = createCosignSession(
		input.relayUrl === undefined ? undefined : String(input.relayUrl),
	);
	const record = startCeremony({ vaultId: input.vaultId, invitePayload: qrPayload });
	// startCeremony re-parses; overwrite session with the minted params for clarity
	record.session = params;
	ceremonies.set(record.ceremonyId, record);
	return { ...record, qrPayload };
};

export const ceremonyStatus = (ceremonyId: string): CeremonyRecord => {
	const record = ceremonies.get(ceremonyId);
	if (!record) throw new Error(`Unknown ceremonyId "${ceremonyId}".`);
	return record;
};

export const abortCeremony = (ceremonyId: string): CeremonyRecord => {
	const record = ceremonies.get(ceremonyId);
	if (!record) throw new Error(`Unknown ceremonyId "${ceremonyId}".`);
	record.status = 'aborted';
	record.message = 'Ceremony aborted by caller.';
	return record;
};

/** Test helper — wipe process slots between cases. */
export const __resetCeremonySlots = (): void => {
	vaults.clear();
	ceremonies.clear();
};
