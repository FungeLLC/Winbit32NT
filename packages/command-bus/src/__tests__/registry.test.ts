import { describe, expect, it, vi } from 'vitest';

import { createCommandRegistry } from '../registry.js';
import type { CommandDescriptor } from '../types.js';

const echo: CommandDescriptor = {
	name: 'echo_upper',
	title: 'Echo upper',
	description: 'Uppercase the given text.',
	params: { text: { type: 'string', description: 'text to uppercase', required: true } },
	handler: ({ text }) => ({ out: String(text).toUpperCase() }),
};

describe('createCommandRegistry — registration', () => {
	it('registers and reads back commands', () => {
		const bus = createCommandRegistry();
		bus.register(echo);
		expect(bus.size).toBe(1);
		expect(bus.has('echo_upper')).toBe(true);
		expect(bus.get('echo_upper')).toBe(echo);
		expect(bus.get('nope')).toBeUndefined();
	});

	it('supports a fluent chain and registerAll', () => {
		const bus = createCommandRegistry();
		const second: CommandDescriptor = { ...echo, name: 'echo_two' };
		expect(bus.register(echo).register(second)).toBe(bus);
		const bus2 = createCommandRegistry();
		bus2.registerAll([echo, second]);
		expect(bus2.size).toBe(2);
	});

	it('rejects duplicate names', () => {
		const bus = createCommandRegistry();
		bus.register(echo);
		expect(() => bus.register(echo)).toThrow(/already registered/);
	});

	it('keeps separate instances isolated (no shared singleton)', () => {
		const a = createCommandRegistry();
		const b = createCommandRegistry();
		a.register(echo);
		expect(a.size).toBe(1);
		expect(b.size).toBe(0);
	});

	it('validates descriptors at registration', () => {
		const bus = createCommandRegistry();
		expect(() => bus.register({ ...echo, name: 'Bad Name' })).toThrow(/invalid command name/);
		expect(() => bus.register({ ...echo, name: '1leading' })).toThrow(/invalid command name/);
		expect(() => bus.register({ ...echo, title: '' })).toThrow(/needs a non-empty title/);
		expect(() => bus.register({ ...echo, description: '' })).toThrow(/needs a non-empty description/);
		// @ts-expect-error handler intentionally wrong for the test
		expect(() => bus.register({ ...echo, handler: 'nope' })).toThrow(/needs a handler/);
		expect(() =>
			// @ts-expect-error param type intentionally wrong
			bus.register({ ...echo, params: { x: { type: 'array', description: 'x' } } }),
		).toThrow(/invalid type/);
		expect(() =>
			// @ts-expect-error missing description
			bus.register({ ...echo, params: { x: { type: 'string' } } }),
		).toThrow(/needs a description/);
	});
});

describe('createCommandRegistry — list', () => {
	const build = () => {
		const bus = createCommandRegistry();
		bus.register({ ...echo, name: 'a_one', app: 'sectools.exe' });
		bus.register({ ...echo, name: 'a_two', app: 'sectools.exe', agentExposed: false });
		bus.register({ ...echo, name: 'b_one', app: 'cosign.exe' });
		return bus;
	};

	it('lists all by default', () => {
		expect(build().list().map((c) => c.name)).toEqual(['a_one', 'a_two', 'b_one']);
	});

	it('filters by app', () => {
		expect(build().list({ app: 'sectools.exe' }).map((c) => c.name)).toEqual(['a_one', 'a_two']);
	});

	it('filters by agentExposed in both directions', () => {
		const bus = build();
		expect(bus.list({ agentExposed: true }).map((c) => c.name)).toEqual(['a_one', 'b_one']);
		expect(bus.list({ agentExposed: false }).map((c) => c.name)).toEqual(['a_two']);
	});
});

describe('createCommandRegistry — execute', () => {
	it('runs a command and returns ok', async () => {
		const bus = createCommandRegistry();
		bus.register(echo);
		await expect(bus.execute('echo_upper', { text: 'hi' })).resolves.toEqual({
			ok: true,
			value: { out: 'HI' },
		});
	});

	it('awaits async handlers', async () => {
		const bus = createCommandRegistry();
		bus.register({ ...echo, name: 'async_echo', handler: async ({ text }) => ({ out: `${text}!` }) });
		await expect(bus.execute('async_echo', { text: 'go' })).resolves.toEqual({
			ok: true,
			value: { out: 'go!' },
		});
	});

	it('returns unknown_command for a missing command (never throws)', async () => {
		const bus = createCommandRegistry();
		const res = await bus.execute('missing');
		expect(res).toEqual({ ok: false, error: { code: 'unknown_command', command: 'missing', message: "no command 'missing'" } });
	});

	it('returns invalid_input on bad params without calling the handler', async () => {
		const handler = vi.fn();
		const bus = createCommandRegistry();
		bus.register({ ...echo, handler });
		const res = await bus.execute('echo_upper', {});
		expect(res.ok).toBe(false);
		if (!res.ok) expect(res.error.code).toBe('invalid_input');
		expect(handler).not.toHaveBeenCalled();
	});

	it('wraps a throwing handler as command_failed', async () => {
		const bus = createCommandRegistry();
		bus.register({ ...echo, name: 'boom', handler: () => { throw new Error('kaboom'); } });
		const res = await bus.execute('boom', { text: 'x' });
		expect(res).toEqual({ ok: false, error: { code: 'command_failed', command: 'boom', message: 'kaboom' } });
	});

	it('defaults input to an empty object', async () => {
		const bus = createCommandRegistry();
		bus.register({
			name: 'no_args',
			title: 'No args',
			description: 'Returns a constant.',
			params: {},
			handler: () => 42,
		});
		await expect(bus.execute('no_args')).resolves.toEqual({ ok: true, value: 42 });
	});
});
