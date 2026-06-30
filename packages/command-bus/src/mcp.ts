/**
 * @fileoverview MCP adapter — projects registered commands into framework-
 * free tool descriptors an MCP server can mount.
 *
 * The output is shape-identical to @winbit32/wallet-kit's `KitToolDescriptor`
 * (name, title, description, flat `params`, async `handler`). winbit32MCP
 * already mounts that shape via `registerWalletKitMcpTools` ->
 * `kitParamsToZodShape`, so an NT app's command surface drops into the live
 * server with no host changes.
 *
 * Each produced handler validates its input then runs, and THROWS on failure
 * (rather than returning a result envelope) so the host's existing try/catch
 * turns it into the host's error format — exactly like the kit's tools do.
 */

import type {
	CommandDescriptor,
	CommandInput,
	CommandToolDescriptor,
} from './types.js';
import type { CommandRegistry } from './registry.js';
import { assertCommandInput } from './validation.js';

/** Options for {@link toToolDescriptors}. */
export interface ToToolDescriptorOptions {
	/** Only export commands owned by this app id. */
	app?: string;
	/**
	 * Predicate deciding which commands to export. Defaults to
	 * "everything except `agentExposed === false`", so human-play windows
	 * opt out by setting `agentExposed: false` on their commands.
	 */
	filter?: (command: CommandDescriptor) => boolean;
}

/** Default export predicate: include unless explicitly hidden from agents. */
const defaultFilter = (command: CommandDescriptor): boolean =>
	command.agentExposed !== false;

/** Wrap one command as a self-validating, throw-on-failure tool descriptor. */
const toToolDescriptor = (command: CommandDescriptor): CommandToolDescriptor => ({
	name: command.name,
	title: command.title,
	description: command.description,
	params: command.params,
	handler: async (input: CommandInput) => {
		assertCommandInput(command.name, input ?? {}, command.params);
		return command.handler(input ?? {});
	},
});

/**
 * Project a registry's commands into MCP tool descriptors. Throws if the
 * selected set somehow contains duplicate names (it cannot, given registry
 * dedupe — this is a belt-and-braces invariant for injected/merged sets).
 */
export const toToolDescriptors = (
	registry: CommandRegistry,
	options: ToToolDescriptorOptions = {},
): CommandToolDescriptor[] => {
	const filter = options.filter ?? defaultFilter;
	const source =
		options.app !== undefined ? registry.list({ app: options.app }) : registry.list();
	const descriptors = source.filter(filter).map(toToolDescriptor);

	const names = descriptors.map((descriptor) => descriptor.name);
	if (new Set(names).size !== names.length) {
		throw new Error(`command-bus MCP: duplicate tool names in ${names.join(', ')}`);
	}
	return descriptors;
};
