import { describe, expect, it } from 'vitest';

import { createCommandRegistry } from '../registry.js';
import { toToolDescriptors } from '../mcp.js';
import type { CommandDescriptor, CommandParamType } from '../types.js';

const PRIMITIVE_TYPES: ReadonlySet<CommandParamType> = new Set([
	'string',
	'number',
	'integer',
	'boolean',
]);

const make = (over: Partial<CommandDescriptor> & Pick<CommandDescriptor, 'name'>): CommandDescriptor => ({
	title: 'T',
	description: 'D',
	params: {},
	handler: () => 'ok',
	...over,
});

describe('toToolDescriptors — shape', () => {
	it('emits the wallet-kit KitToolDescriptor shape (name/title/description/params/handler)', () => {
		const bus = createCommandRegistry();
		bus.register(
			make({
				name: 'scan_start',
				title: 'Start scan',
				description: 'Start a scan.',
				params: { ufvk: { type: 'string', description: 'viewing key', required: true } },
			}),
		);

		const [tool] = toToolDescriptors(bus);
		expect(Object.keys(tool!).sort()).toEqual(['description', 'handler', 'name', 'params', 'title']);
		expect(tool!.name).toBe('scan_start');
		expect(typeof tool!.handler).toBe('function');
	});

	it('keeps every param a host-mappable primitive (so kitParamsToZodShape works)', () => {
		const bus = createCommandRegistry();
		bus.register(
			make({
				name: 'mixed',
				params: {
					s: { type: 'string', description: 's' },
					n: { type: 'number', description: 'n' },
					i: { type: 'integer', description: 'i' },
					b: { type: 'boolean', description: 'b' },
				},
			}),
		);
		const [tool] = toToolDescriptors(bus);
		for (const spec of Object.values(tool!.params)) {
			expect(PRIMITIVE_TYPES.has(spec.type)).toBe(true);
			expect(typeof spec.description).toBe('string');
		}
	});

	it('does not leak NT-only metadata (app/summary/example/custody) into descriptors', () => {
		const bus = createCommandRegistry();
		bus.register(
			make({ name: 'meta', app: 'x.exe', summary: 's', custody: 'cosign', example: { args: {}, does: 'd' } }),
		);
		const [tool] = toToolDescriptors(bus);
		expect(tool).not.toHaveProperty('app');
		expect(tool).not.toHaveProperty('summary');
		expect(tool).not.toHaveProperty('custody');
		expect(tool).not.toHaveProperty('example');
	});
});

describe('toToolDescriptors — filtering', () => {
	const build = () => {
		const bus = createCommandRegistry();
		bus.register(make({ name: 'public_one', app: 'a.exe' }));
		bus.register(make({ name: 'hidden_one', app: 'a.exe', agentExposed: false }));
		bus.register(make({ name: 'other_app', app: 'b.exe' }));
		return bus;
	};

	it('excludes agentExposed:false by default', () => {
		expect(toToolDescriptors(build()).map((t) => t.name)).toEqual(['public_one', 'other_app']);
	});

	it('scopes to a single app', () => {
		expect(toToolDescriptors(build(), { app: 'a.exe' }).map((t) => t.name)).toEqual(['public_one']);
	});

	it('honours a custom filter', () => {
		const names = toToolDescriptors(build(), { filter: (c) => c.name.startsWith('other') }).map((t) => t.name);
		expect(names).toEqual(['other_app']);
	});
});

describe('toToolDescriptors — handler behaviour (host parity)', () => {
	it('validates input and THROWS on failure so the host can wrap it', async () => {
		const bus = createCommandRegistry();
		bus.register(
			make({
				name: 'needs_text',
				params: { text: { type: 'string', description: 'text', required: true } },
				handler: ({ text }) => String(text).toUpperCase(),
			}),
		);
		const [tool] = toToolDescriptors(bus);
		await expect(tool!.handler({})).rejects.toThrow(/missing required param 'text'/);
		await expect(tool!.handler({ text: 'hi' })).resolves.toBe('HI');
	});

	it('propagates a throwing handler (host turns it into its error envelope)', async () => {
		const bus = createCommandRegistry();
		bus.register(make({ name: 'boom', handler: () => { throw new Error('nope'); } }));
		const [tool] = toToolDescriptors(bus);
		await expect(tool!.handler({})).rejects.toThrow('nope');
	});
});
