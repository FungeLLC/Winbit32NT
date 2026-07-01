import { describe, expect, it } from 'vitest';

import { createCommandRegistry, toToolDescriptors } from '@winbit32/command-bus';

import { createSecToolsCommands, SECTOOLS_APP } from '../commands.js';

const registry = () => {
	const bus = createCommandRegistry();
	bus.registerAll(createSecToolsCommands());
	return bus;
};

describe('createSecToolsCommands', () => {
	it('exposes the five winbit32_* SecTools tools, all local (custody none)', () => {
		const commands = createSecToolsCommands();
		expect(commands.map((c) => c.name).sort()).toEqual([
			'phrase_complete',
			'phrase_generate',
			'phrase_validate',
			'shamir_combine',
			'shamir_split',
		]);
		for (const command of commands) {
			expect(command.app).toBe(SECTOOLS_APP);
			expect(command.custody).toBe('none');
		}
	});

	it('is a factory — fresh instances each call (no shared state)', () => {
		expect(createSecToolsCommands()).not.toBe(createSecToolsCommands());
	});

	it('registers on a bus and runs from the "UI" side', async () => {
		const bus = registry();
		expect(bus.size).toBe(5);

		const valid = await bus.execute('phrase_validate', {
			phrase: 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
		});
		expect(valid).toEqual({ ok: true, value: { valid: true, wordCount: 12, lengthValid: true, invalidWords: [] } });

		const gen = await bus.execute('phrase_generate', { wordCount: 24 });
		expect(gen.ok).toBe(true);
		if (gen.ok) expect((gen.value as { wordCount: number }).wordCount).toBe(24);
	});

	it('is mountable by an MCP host and shares the SAME handler (UI↔MCP loop)', async () => {
		const bus = registry();
		const tools = toToolDescriptors(bus);
		expect(tools.map((t) => t.name).sort()).toEqual([
			'phrase_complete',
			'phrase_generate',
			'phrase_validate',
			'shamir_combine',
			'shamir_split',
		]);

		// Split from the "MCP" side, combine from the "UI" side — one implementation.
		const splitTool = tools.find((t) => t.name === 'shamir_split');
		const split = (await splitTool!.handler({ secretHex: 'deadbeef', shares: 4, threshold: 2 })) as { shares: string[] };
		expect(split.shares).toHaveLength(4);

		const combined = await bus.execute('shamir_combine', { sharesText: `${split.shares[0]} ${split.shares[3]}` });
		expect(combined).toEqual({ ok: true, value: { secretHex: 'deadbeef' } });
	});

	it('surfaces handler failures as structured errors (never throws to the UI)', async () => {
		const bus = registry();
		const result = await bus.execute('shamir_split', { secretHex: 'nothex', shares: 3, threshold: 2 });
		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.error.message).toMatch(/hex/);
	});
});
