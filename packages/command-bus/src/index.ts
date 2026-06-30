/**
 * @fileoverview @winbit32/command-bus — the Winbit32NT command kernel.
 *
 * Register a capability once; run it from the desktop UI and from an MCP
 * agent through the same handler. This is the "PowerShell moment": the GUI
 * becomes one caller of the command surface, the agent another.
 *
 * @example Define, run from the UI, mount on an MCP server
 * ```ts
 * import { createCommandRegistry, toToolDescriptors } from '@winbit32/command-bus';
 *
 * const bus = createCommandRegistry();
 * bus.register({
 *   name: 'phrase_validate',
 *   title: 'Validate seed phrase',
 *   description: 'Check a BIP-39 phrase (membership, length, checksum).',
 *   app: 'sectools.exe',
 *   params: { phrase: { type: 'string', description: 'space-separated words', required: true } },
 *   handler: ({ phrase }) => validateBip39(String(phrase)),
 * });
 *
 * // UI (a button): never throws, returns a result envelope
 * const result = await bus.execute('phrase_validate', { phrase });
 *
 * // MCP (winbit32MCP): mount with the same code path it uses for wallet-kit
 * for (const tool of toToolDescriptors(bus)) {
 *   server.registerTool(`winbit32_${tool.name}`, {
 *     title: tool.title,
 *     description: tool.description,
 *     inputSchema: kitParamsToZodShape(tool.params),
 *   }, async (input) => asContent(await tool.handler(input)));
 * }
 * ```
 */

export {
	createCommandRegistry,
	type CommandRegistry,
	type CommandResult,
	type CommandError,
	type CommandListFilter,
} from './registry.js';

export {
	toToolDescriptors,
	type ToToolDescriptorOptions,
} from './mcp.js';

export {
	assertCommandInput,
	paramsToJsonSchema,
	typeOk,
} from './validation.js';

export type {
	CommandDescriptor,
	CommandToolDescriptor,
	CommandParam,
	CommandParams,
	CommandParamType,
	CommandInput,
	CommandCustody,
	CommandExample,
	CommandJsonSchema,
	CommandJsonSchemaProperty,
} from './types.js';
