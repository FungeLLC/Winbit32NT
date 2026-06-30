/**
 * @fileoverview The command registry — the bus every NT app registers onto.
 *
 * Apps `register` commands; the desktop `execute`s them for the human; the
 * MCP adapter (see ./mcp) projects them for agents. `execute` never throws —
 * it returns a discriminated {@link CommandResult} so React and agents alike
 * get predictable handling. Command handlers themselves may throw a plain
 * `Error(message)`; the registry catches and wraps it.
 */

import type { CommandDescriptor, CommandInput } from './types.js';
import { assertCommandInput } from './validation.js';

/** Error codes the registry can return from {@link CommandRegistry.execute}. */
const ERR_UNKNOWN_COMMAND = 'unknown_command';
const ERR_INVALID_INPUT = 'invalid_input';
const ERR_COMMAND_FAILED = 'command_failed';

/** Command names: snake_case, starting with a lowercase letter. */
const COMMAND_NAME_RE = /^[a-z][a-z0-9_]*$/;
const VALID_PARAM_TYPES: ReadonlySet<string> = new Set([
	'string',
	'number',
	'integer',
	'boolean',
]);

/** A structured failure from a command run. */
export interface CommandError {
	code: string;
	command: string;
	message: string;
}

/** The discriminated result of {@link CommandRegistry.execute}. */
export type CommandResult =
	| { ok: true; value: unknown }
	| { ok: false; error: CommandError };

/** Optional filter for {@link CommandRegistry.list}. */
export interface CommandListFilter {
	/** Only commands owned by this app id. */
	app?: string;
	/** `true` = agent-exposed only; `false` = hidden-from-agents only. */
	agentExposed?: boolean;
}

/** The public surface of a command registry instance. */
export interface CommandRegistry {
	/** Register one command. Throws on an invalid descriptor or a name clash. */
	register(descriptor: CommandDescriptor): CommandRegistry;
	/** Register many commands (any iterable). */
	registerAll(descriptors: Iterable<CommandDescriptor>): CommandRegistry;
	/** Is a command registered under `name`? */
	has(name: string): boolean;
	/** Get a command descriptor by name (or `undefined`). */
	get(name: string): CommandDescriptor | undefined;
	/** List registered commands, optionally filtered. */
	list(filter?: CommandListFilter): CommandDescriptor[];
	/** Validate input then run; resolves a {@link CommandResult}, never throws. */
	execute(name: string, input?: CommandInput): Promise<CommandResult>;
	/** Number of registered commands. */
	readonly size: number;
}

const messageOf = (err: unknown): string =>
	err instanceof Error ? err.message : String(err);

/** Throw if `descriptor` is not a usable command (fail fast at registration). */
const assertDescriptor = (descriptor: CommandDescriptor): void => {
	if (!descriptor || typeof descriptor !== 'object') {
		throw new Error('command-bus: descriptor must be an object');
	}
	const { name } = descriptor;
	if (typeof name !== 'string' || !COMMAND_NAME_RE.test(name)) {
		throw new Error(
			`command-bus: invalid command name ${JSON.stringify(name)} (expected snake_case matching ${COMMAND_NAME_RE})`,
		);
	}
	if (typeof descriptor.title !== 'string' || descriptor.title.length === 0) {
		throw new Error(`command-bus: command '${name}' needs a non-empty title`);
	}
	if (typeof descriptor.description !== 'string' || descriptor.description.length === 0) {
		throw new Error(`command-bus: command '${name}' needs a non-empty description`);
	}
	if (typeof descriptor.handler !== 'function') {
		throw new Error(`command-bus: command '${name}' needs a handler function`);
	}
	if (descriptor.params == null || typeof descriptor.params !== 'object') {
		throw new Error(`command-bus: command '${name}' params must be an object`);
	}
	for (const [key, spec] of Object.entries(descriptor.params)) {
		if (!spec || typeof spec !== 'object') {
			throw new Error(`command-bus: command '${name}' param '${key}' must be an object`);
		}
		if (!VALID_PARAM_TYPES.has(spec.type)) {
			throw new Error(
				`command-bus: command '${name}' param '${key}' has invalid type ${JSON.stringify(spec.type)}`,
			);
		}
		if (typeof spec.description !== 'string' || spec.description.length === 0) {
			throw new Error(`command-bus: command '${name}' param '${key}' needs a description`);
		}
	}
};

/**
 * Create an isolated command registry. Each desktop session (or test) gets
 * its own instance — there is no module-level singleton, so state never
 * leaks between callers.
 */
export const createCommandRegistry = (): CommandRegistry => {
	const commands = new Map<string, CommandDescriptor>();

	const registry: CommandRegistry = {
		register(descriptor) {
			assertDescriptor(descriptor);
			if (commands.has(descriptor.name)) {
				throw new Error(`command-bus: command '${descriptor.name}' already registered`);
			}
			commands.set(descriptor.name, descriptor);
			return registry;
		},

		registerAll(descriptors) {
			for (const descriptor of descriptors) registry.register(descriptor);
			return registry;
		},

		has(name) {
			return commands.has(name);
		},

		get(name) {
			return commands.get(name);
		},

		list(filter) {
			let out = [...commands.values()];
			if (filter?.app !== undefined) {
				out = out.filter((command) => command.app === filter.app);
			}
			if (filter?.agentExposed !== undefined) {
				out = out.filter(
					(command) => (command.agentExposed !== false) === filter.agentExposed,
				);
			}
			return out;
		},

		async execute(name, input = {}) {
			const command = commands.get(name);
			if (!command) {
				return {
					ok: false,
					error: { code: ERR_UNKNOWN_COMMAND, command: name, message: `no command '${name}'` },
				};
			}
			try {
				assertCommandInput(name, input ?? {}, command.params);
			} catch (err) {
				return {
					ok: false,
					error: { code: ERR_INVALID_INPUT, command: name, message: messageOf(err) },
				};
			}
			try {
				const value = await command.handler(input ?? {});
				return { ok: true, value };
			} catch (err) {
				return {
					ok: false,
					error: { code: ERR_COMMAND_FAILED, command: name, message: messageOf(err) },
				};
			}
		},

		get size() {
			return commands.size;
		},
	};

	return registry;
};
