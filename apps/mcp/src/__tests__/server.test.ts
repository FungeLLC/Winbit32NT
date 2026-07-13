/**
 * @fileoverview NT-MCP smoke tests — a real MCP Client speaks the protocol
 * to the real server over a linked in-memory transport pair: initialize →
 * tools/list → tools/call. This is the headless proof that the NT command
 * bus IS an MCP tool surface (no React, no browser, no process spawn).
 */

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createCommandRegistry } from '@winbit32/command-bus';
import { describe, expect, it } from 'vitest';

import { buildNtRegistry, createNtMcpServer, DEFAULT_TOOL_PREFIX, SERVER_NAME } from '../server.js';

/** The tool names the deployed winbit32MCP server serves for this family. */
const DEPLOYED_TOOL_NAMES = [
	'winbit32_phrase_validate',
	'winbit32_phrase_complete',
	'winbit32_phrase_generate',
	'winbit32_shamir_split',
	'winbit32_shamir_combine',
];

/** Wallet-kit scanner tools (view-key observe + broadcast hex). */
const WALLET_TOOL_NAMES = [
	'winbit32_zec_scan_start',
	'winbit32_zec_scan_status',
	'winbit32_zec_scan_cancel',
	'winbit32_zec_utxos',
	'winbit32_zec_broadcast',
	'winbit32_xmr_scan_start',
	'winbit32_xmr_scan_status',
	'winbit32_xmr_scan_cancel',
];

/** The full headless surface = deployed parity + NT-first additions. */
const NT_TOOL_NAMES = [
	...DEPLOYED_TOOL_NAMES,
	'winbit32_phrase_hunt_missing',
	'winbit32_cosign_session_create',
	'winbit32_cosign_invite_parse',
	'winbit32_cosign_vault_load',
	'winbit32_cosign_vault_status',
	'winbit32_cosign_sign_start',
	'winbit32_cosign_sign_status',
	'winbit32_cosign_sign_abort',
	...WALLET_TOOL_NAMES,
];

/** Boot a linked client+server pair; callers get the connected client. */
const connect = async (server = createNtMcpServer()): Promise<Client> => {
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	const client = new Client({ name: 'nt-mcp-test', version: '0.0.0' });
	await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
	return client;
};

/** Unwrap the single-JSON-text content envelope every NT tool returns. */
const jsonOf = (result: { content?: unknown }): unknown => {
	const content = result.content as Array<{ type: string; text: string }>;
	expect(content).toHaveLength(1);
	expect(content[0]!.type).toBe('text');
	return JSON.parse(content[0]!.text);
};

describe('nt-mcp — initialize + tools/list', () => {
	it('identifies as winbit32-nt and lists the SecTools tools under the deployed names', async () => {
		const client = await connect();
		expect(client.getServerVersion()?.name).toBe(SERVER_NAME);

		const { tools } = await client.listTools();
		const names = tools.map((tool) => tool.name);
		// The deployed-parity family is present name-for-name…
		expect(names).toEqual(expect.arrayContaining(DEPLOYED_TOOL_NAMES));
		// …plus Phrase Hunter, Cosigner, and the wallet-kit bridge.
		expect(names.sort()).toEqual([...NT_TOOL_NAMES].sort());
	});

	it('serves each tool the bus JSON Schema (types, required, enum, bounds)', async () => {
		const client = await connect();
		const { tools } = await client.listTools();
		const byName = new Map(tools.map((tool) => [tool.name, tool]));

		const validate = byName.get('winbit32_phrase_validate')!;
		expect(validate.inputSchema).toMatchObject({
			type: 'object',
			properties: { phrase: { type: 'string' } },
			required: ['phrase'],
			additionalProperties: false,
		});

		const generate = byName.get('winbit32_phrase_generate')!;
		expect((generate.inputSchema.properties as Record<string, { enum?: number[] }>)['wordCount']!.enum)
			.toEqual([12, 15, 18, 21, 24]);

		const split = byName.get('winbit32_shamir_split')!;
		expect((split.inputSchema.properties as Record<string, { minimum?: number; maximum?: number }>)['shares'])
			.toMatchObject({ minimum: 2, maximum: 255 });
	});

	it('honours a custom tool prefix (NT_MCP_TOOL_PREFIX seam)', async () => {
		const client = await connect(createNtMcpServer({ toolPrefix: 'nt' }));
		const { tools } = await client.listTools();
		expect(tools.every((tool) => tool.name.startsWith('nt_'))).toBe(true);
		expect(DEFAULT_TOOL_PREFIX).toBe('winbit32');
	});
});

describe('nt-mcp — tools/call', () => {
	it('validates a known-good phrase', async () => {
		const client = await connect();
		const result = await client.callTool({
			name: 'winbit32_phrase_validate',
			arguments: { phrase: 'legal winner thank year wave sausage worth useful legal winner thank yellow' },
		});
		expect(jsonOf(result)).toMatchObject({ valid: true, wordCount: 12 });
	});

	it('generates a phrase that then validates', async () => {
		const client = await connect();
		const generated = jsonOf(
			await client.callTool({ name: 'winbit32_phrase_generate', arguments: { wordCount: 12 } }),
		) as { phrase: string; wordCount: number };
		expect(generated.wordCount).toBe(12);

		const checked = jsonOf(
			await client.callTool({ name: 'winbit32_phrase_validate', arguments: { phrase: generated.phrase } }),
		);
		expect(checked).toMatchObject({ valid: true });
	});

	it('round-trips a cosign session: create → parse through the protocol', async () => {
		const client = await connect();
		const created = jsonOf(
			await client.callTool({ name: 'winbit32_cosign_session_create', arguments: {} }),
		) as { sessionId: string; qrPayload: string; deepLink: string };
		expect(created.qrPayload.startsWith('WB32COSIGN:1:')).toBe(true);

		// Parse the deep link (not the raw payload) — the harder path.
		const parsed = jsonOf(
			await client.callTool({
				name: 'winbit32_cosign_invite_parse',
				arguments: { payload: created.deepLink },
			}),
		);
		expect(parsed).toMatchObject({
			kind: 'wb32cosign',
			sessionId: created.sessionId,
			hasEncKey: true,
		});
	});

	it('round-trips Shamir split → combine through the protocol', async () => {
		const client = await connect();
		const split = jsonOf(
			await client.callTool({
				name: 'winbit32_shamir_split',
				arguments: { secretHex: 'deadbeefcafe1234', shares: 5, threshold: 3 },
			}),
		) as { shares: string[] };
		expect(split.shares).toHaveLength(5);

		const combined = jsonOf(
			await client.callTool({
				name: 'winbit32_shamir_combine',
				arguments: { sharesText: split.shares.slice(0, 3).join('\n') },
			}),
		);
		expect(combined).toEqual({ secretHex: 'deadbeefcafe1234' });
	});

	it('flags invalid input via the bus validator (isError + message, no throw)', async () => {
		const client = await connect();
		const result = await client.callTool({ name: 'winbit32_shamir_split', arguments: { secretHex: 'abcd' } });
		expect(result.isError).toBe(true);
		expect(jsonOf(result)).toMatchObject({
			error: { code: 'tool_failed', message: expect.stringContaining('shares') },
		});
	});

	it('flags an unknown tool without crashing the server', async () => {
		const client = await connect();
		const result = await client.callTool({ name: 'winbit32_nonsense', arguments: {} });
		expect(result.isError).toBe(true);
		expect(jsonOf(result)).toMatchObject({ error: { code: 'unknown_tool' } });
	});

	it('serves an injected registry (the seam future core packages register through)', async () => {
		const registry = createCommandRegistry().register({
			name: 'echo_upper',
			title: 'Echo Upper',
			description: 'Upper-case the given text.',
			params: { text: { type: 'string', description: 'text to shout', required: true } },
			handler: ({ text }) => ({ shouted: String(text).toUpperCase() }),
		});
		const client = await connect(createNtMcpServer({ registry, toolPrefix: 'demo' }));

		const { tools } = await client.listTools();
		expect(tools.map((tool) => tool.name)).toEqual(['demo_echo_upper']);
		expect(jsonOf(await client.callTool({ name: 'demo_echo_upper', arguments: { text: 'hi' } })))
			.toEqual({ shouted: 'HI' });
	});
});

describe('nt-mcp — registry contents', () => {
	it('buildNtRegistry carries exactly the headless command surface', () => {
		const registry = buildNtRegistry();
		expect(registry.list().map((command) => command.name).sort()).toEqual([
			'cosign_invite_parse',
			'cosign_session_create',
			'cosign_sign_abort',
			'cosign_sign_start',
			'cosign_sign_status',
			'cosign_vault_load',
			'cosign_vault_status',
			'phrase_complete',
			'phrase_generate',
			'phrase_hunt_missing',
			'phrase_validate',
			'shamir_combine',
			'shamir_split',
			'xmr_scan_cancel',
			'xmr_scan_start',
			'xmr_scan_status',
			'zec_broadcast',
			'zec_scan_cancel',
			'zec_scan_start',
			'zec_scan_status',
			'zec_utxos',
		]);
	});
});
