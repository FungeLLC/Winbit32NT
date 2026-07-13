/**
 * Bridge coverage: kit descriptors become bus commands and execute through
 * the registry with injected fake scanner clients (no network).
 */

import { describe, expect, it, vi } from 'vitest';

import { createCommandRegistry, toToolDescriptors } from '@winbit32/command-bus';

import { createWalletCommands, WALLET_APP } from '../commands.js';

const fakeZec = {
	startOrchardScanJob: vi.fn(async () => ({
		success: true,
		data: { jobId: 'j1', jobToken: 't1' },
	})),
	getOrchardScanJob: vi.fn(async () => ({
		success: true,
		data: {
			job: {
				status: 'succeeded',
				progress: 1,
				finishedAt: 'now',
				results: { notes: [{ value: 100 }] },
			},
		},
	})),
	cancelOrchardScanJob: vi.fn(async () => ({ success: true, data: { cancelled: true } })),
	getUtxos: vi.fn(async () => ({
		success: true,
		data: { address: 't1', utxoCount: 0, utxos: [], currentBlockHeight: 1 },
	})),
	broadcastRawTransaction: vi.fn(async () => ({ success: true, data: { txid: 'deadbeef' } })),
};

describe('createWalletCommands', () => {
	it('exposes the Zcash kit surface under wallet.exe (no Monero when disabled)', () => {
		const commands = createWalletCommands({ zcash: { client: fakeZec as never }, monero: false });
		expect(commands.map((c) => c.name).sort()).toEqual([
			'zec_broadcast',
			'zec_scan_cancel',
			'zec_scan_start',
			'zec_scan_status',
			'zec_utxos',
		]);
		for (const command of commands) {
			expect(command.app).toBe(WALLET_APP);
		}
		expect(commands.find((c) => c.name === 'zec_broadcast')?.custody).toBe('key');
		expect(commands.find((c) => c.name === 'zec_scan_start')?.custody).toBe('none');
	});

	it('runs zec_scan_start through the bus and projects to MCP tools', async () => {
		const bus = createCommandRegistry().registerAll(
			createWalletCommands({ zcash: { client: fakeZec as never }, monero: false }),
		);
		const result = await bus.execute('zec_scan_start', { ufvk: 'uview1test' });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.value).toEqual({ jobId: 'j1', jobToken: 't1' });
		expect(fakeZec.startOrchardScanJob).toHaveBeenCalled();

		const tools = toToolDescriptors(bus);
		expect(tools.map((t) => t.name)).toContain('zec_scan_start');
	});
});
