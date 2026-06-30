import { describe, expect, it, vi } from 'vitest';

import { createCommandRegistry } from '../registry.js';
import { toToolDescriptors } from '../mcp.js';
import type { CommandDescriptor } from '../types.js';

/**
 * The "PowerShell moment" as an executable assertion: ONE handler, reached
 * identically by the human transport (the desktop UI calling `execute`) and
 * the agent transport (an MCP tool descriptor's `handler`). If these two
 * ever diverge, parity is broken and this test fails.
 */
describe('UI <-> MCP parity', () => {
	const buildBus = (spy: ReturnType<typeof vi.fn>) => {
		const command: CommandDescriptor = {
			name: 'split_plan',
			title: 'Plan an amount split',
			description: 'Split an amount into N equal pieces.',
			app: 'zcashamounts.exe',
			params: {
				amount: { type: 'number', description: 'total amount', required: true, minimum: 0 },
				pieces: { type: 'integer', description: 'how many pieces', required: true, minimum: 1 },
			},
			handler: (input) => {
				spy();
				const amount = input.amount as number;
				const pieces = input.pieces as number;
				return { each: amount / pieces, pieces };
			},
		};
		const bus = createCommandRegistry();
		bus.register(command);
		return bus;
	};

	it('returns the same value through both transports, via the same handler', async () => {
		const spy = vi.fn();
		const bus = buildBus(spy);
		const input = { amount: 10, pieces: 4 };
		const expected = { each: 2.5, pieces: 4 };

		// Human transport (a button / wizard step).
		const ui = await bus.execute('split_plan', input);
		expect(ui).toEqual({ ok: true, value: expected });

		// Agent transport (mounted as an MCP tool).
		const [tool] = toToolDescriptors(bus);
		const mcp = await tool!.handler(input);
		expect(mcp).toEqual(expected);

		// One implementation underneath: same handler ran for both calls,
		// and the UI's unwrapped value equals the MCP result.
		expect(spy).toHaveBeenCalledTimes(2);
		expect(ui.ok && ui.value).toEqual(mcp);
	});

	it('enforces the same validation on both transports', async () => {
		const bus = buildBus(vi.fn());

		// UI path: structured failure, no throw.
		const uiBad = await bus.execute('split_plan', { amount: 10 });
		expect(uiBad.ok).toBe(false);
		if (!uiBad.ok) expect(uiBad.error.message).toMatch(/missing required param 'pieces'/);

		// MCP path: throws the same message for the host to wrap.
		const [tool] = toToolDescriptors(bus);
		await expect(tool!.handler({ amount: 10 })).rejects.toThrow(/missing required param 'pieces'/);
	});
});
