/**
 * @fileoverview The NT-MCP server factory — the headless proof of the
 * "PowerShell moment".
 *
 * It mounts the SAME command bus the desktop runs — no React, no window
 * manager, no browser — on a Model Context Protocol server. `tools/list`
 * serves each command's JSON Schema straight from the bus's own
 * `paramsToJsonSchema`; `tools/call` runs the self-validating handler that
 * `toToolDescriptors` produces (the very handler a desktop button calls).
 * One implementation, two transports, zero host-side re-declaration.
 *
 * Tool names default to the deployed server's `winbit32_` prefix so this
 * entry can be run head-to-head against mcp.winbit32.com: `tools/list` here
 * and there advertise identically named `winbit32_phrase_*` /
 * `winbit32_shamir_*` tools with the same behaviour underneath.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
	CallToolRequestSchema,
	ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import {
	createCommandRegistry,
	paramsToJsonSchema,
	toToolDescriptors,
	type CommandRegistry,
	type CommandToolDescriptor,
} from '@winbit32/command-bus';
import { createCosignCommands } from '@winbit32/cosign-core';
import { createPhraseHunterCommands, createSecToolsCommands } from '@winbit32/sectools-core';
import { createWalletCommands } from '@winbit32/wallet-bridge';

/** Server identity, reported during the MCP `initialize` handshake. */
export const SERVER_NAME = 'winbit32-nt';
export const SERVER_VERSION = '0.0.1';

/** Default tool-name prefix — matches the deployed winbit32MCP tools. */
export const DEFAULT_TOOL_PREFIX = 'winbit32';

/** Options for {@link createNtMcpServer}. */
export interface NtMcpServerOptions {
	/**
	 * The command bus to serve. Defaults to {@link buildNtRegistry} — the
	 * full headless NT command surface. Inject a custom registry to serve a
	 * different (or test) command set.
	 */
	registry?: CommandRegistry;
	/** Tool-name prefix (no trailing underscore). Default `winbit32`. */
	toolPrefix?: string;
}

/**
 * Build the headless NT command registry: every command the NT core can run
 * without a browser. SecTools, Phrase Hunter, Cosigner (session/vault/ceremony
 * park), and the wallet-kit scanner bridge (ZEC/XMR view-key scans, UTXOs,
 * broadcast). As more core packages land they register here.
 */
export const buildNtRegistry = (): CommandRegistry =>
	createCommandRegistry()
		.registerAll(createSecToolsCommands())
		.registerAll(createPhraseHunterCommands())
		.registerAll(createCosignCommands())
		.registerAll(createWalletCommands());

/** MCP result envelope: a single JSON text block, as the deployed host emits. */
const asContent = (value: unknown) => ({
	content: [{ type: 'text' as const, text: JSON.stringify(value) }],
});

const messageOf = (err: unknown): string =>
	err instanceof Error ? err.message : String(err);

/**
 * Create a ready-to-connect MCP server over an NT command registry.
 * Transport-agnostic: `main.ts` connects it to stdio; tests connect it to an
 * in-memory pair.
 */
export const createNtMcpServer = (options: NtMcpServerOptions = {}): Server => {
	const registry = options.registry ?? buildNtRegistry();
	const prefix = options.toolPrefix ?? DEFAULT_TOOL_PREFIX;

	// Project the bus once at startup: names are stable for a server's life.
	const tools = new Map<string, CommandToolDescriptor>(
		toToolDescriptors(registry).map((tool) => [`${prefix}_${tool.name}`, tool]),
	);

	const server = new Server(
		{ name: SERVER_NAME, version: SERVER_VERSION },
		{ capabilities: { tools: {} } },
	);

	server.setRequestHandler(ListToolsRequestSchema, () => ({
		tools: [...tools.entries()].map(([name, tool]) => ({
			name,
			title: tool.title,
			description: tool.description,
			inputSchema: paramsToJsonSchema(tool.params),
		})),
	}));

	server.setRequestHandler(CallToolRequestSchema, async (request) => {
		const tool = tools.get(request.params.name);
		if (!tool) {
			return {
				...asContent({ error: { code: 'unknown_tool', message: `no tool '${request.params.name}'` } }),
				isError: true,
			};
		}
		try {
			// The descriptor handler validates input (assertCommandInput) then
			// runs — the same two steps the desktop UI's `execute` performs.
			return asContent(await tool.handler(request.params.arguments ?? {}));
		} catch (err) {
			return { ...asContent({ error: { code: 'tool_failed', message: messageOf(err) } }), isError: true };
		}
	});

	return server;
};
