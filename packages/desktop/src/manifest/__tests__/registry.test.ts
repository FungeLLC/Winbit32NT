import { describe, expect, it } from 'vitest';

import { createCommandRegistry, toToolDescriptors } from '@winbit32/command-bus';
import type { CommandDescriptor } from '@winbit32/command-bus';

import {
	collectCommands,
	findProgram,
	flattenPrograms,
	programCommands,
	programHashSlug,
	registerManifestCommands,
} from '../registry.js';
import type { Manifest } from '../types.js';

const cmd = (over: Partial<CommandDescriptor> & { name: string }): CommandDescriptor => ({
	title: 'T',
	description: 'D',
	params: {},
	handler: () => 'ok',
	...over,
});

const manifest: Manifest = [
	{
		progName: 'progman.exe',
		title: 'Program Manager',
		programs: [
			{
				progName: 'sectools.exe',
				title: 'Security Tools',
				commands: [
					cmd({ name: 'phrase_validate', title: 'Validate phrase', description: 'Check a phrase.' }),
				],
				programs: [
					{
						progName: 'split.exe',
						title: 'Split',
						commands: [cmd({ name: 'shamir_split', title: 'Split', description: 'Split a secret.' })],
					},
				],
			},
			{ progName: 'open.exe', title: 'Open…', openLevel: -1 },
		],
	},
];

describe('findProgram', () => {
	it('finds nested programs with or without the .exe suffix', () => {
		expect(findProgram(manifest, 'split.exe')?.title).toBe('Split');
		expect(findProgram(manifest, 'sectools')?.title).toBe('Security Tools');
	});

	it('skips openLevel stubs and returns undefined for misses', () => {
		expect(findProgram(manifest, 'open.exe')).toBeUndefined();
		expect(findProgram(manifest, 'nope.exe')).toBeUndefined();
	});
});

describe('programHashSlug', () => {
	it('strips the .exe suffix (any case) and leaves other names alone', () => {
		expect(programHashSlug('phunter.exe')).toBe('phunter');
		expect(programHashSlug('SECTOOLS.EXE')).toBe('SECTOOLS');
		expect(programHashSlug('readme.txt')).toBe('readme.txt');
	});

	it('round-trips through findProgram for deep-linking', () => {
		expect(findProgram(manifest, programHashSlug('sectools.exe'))?.progName).toBe('sectools.exe');
	});
});

describe('flattenPrograms / programCommands', () => {
	it('flattens the tree depth-first', () => {
		expect(flattenPrograms(manifest).map((p) => p.progName)).toEqual([
			'progman.exe',
			'sectools.exe',
			'split.exe',
			'open.exe',
		]);
	});

	it('returns a window’s own declared commands', () => {
		expect(programCommands(manifest, 'sectools.exe').map((c) => c.name)).toEqual(['phrase_validate']);
		expect(programCommands(manifest, 'open.exe')).toEqual([]);
	});
});

describe('collectCommands', () => {
	it('gathers all commands and defaults app to the owning progName', () => {
		const commands = collectCommands(manifest);
		expect(commands.map((c) => c.name).sort()).toEqual(['phrase_validate', 'shamir_split']);
		const byName = Object.fromEntries(commands.map((c) => [c.name, c]));
		expect(byName.phrase_validate?.app).toBe('sectools.exe');
		expect(byName.shamir_split?.app).toBe('split.exe');
	});

	it('preserves an explicitly set app', () => {
		const m: Manifest = [{ progName: 'a.exe', title: 'A', commands: [cmd({ name: 'x', app: 'custom.exe' })] }];
		expect(collectCommands(m)[0]?.app).toBe('custom.exe');
	});

	it('does not mutate the source descriptor', () => {
		const original = cmd({ name: 'y' });
		const m: Manifest = [{ progName: 'a.exe', title: 'A', commands: [original] }];
		collectCommands(m);
		expect(original.app).toBeUndefined();
	});
});

describe('registerManifestCommands — the PowerShell-moment wiring', () => {
	it('registers every command and makes them callable + agent-mountable', async () => {
		const bus = createCommandRegistry();
		const result = registerManifestCommands(bus, manifest);

		expect(result.count).toBe(2);
		expect(result.names.sort()).toEqual(['phrase_validate', 'shamir_split']);

		// Enumerable per-window (what the AI titlebar button uses).
		expect(bus.list({ app: 'sectools.exe' }).map((c) => c.name)).toEqual(['phrase_validate']);

		// Callable by the UI…
		await expect(bus.execute('phrase_validate')).resolves.toEqual({ ok: true, value: 'ok' });

		// …and mountable by an MCP host.
		expect(toToolDescriptors(bus).map((t) => t.name).sort()).toEqual(['phrase_validate', 'shamir_split']);
	});

	it('throws on a duplicate command name across the manifest', () => {
		const dup: Manifest = [
			{ progName: 'a.exe', title: 'A', commands: [cmd({ name: 'dup' })] },
			{ progName: 'b.exe', title: 'B', commands: [cmd({ name: 'dup' })] },
		];
		expect(() => registerManifestCommands(createCommandRegistry(), dup)).toThrow(/already registered/);
	});
});
