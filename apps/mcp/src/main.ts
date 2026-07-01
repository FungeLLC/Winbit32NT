/**
 * @fileoverview The NT-MCP stdio entry. `node dist/main.js` (or the
 * `winbit32-nt-mcp` bin) speaks Model Context Protocol on stdin/stdout —
 * point an MCP client at it and every headless NT command is a tool.
 *
 * All logging goes to stderr: stdout is the protocol channel.
 *
 * Env:
 *   NT_MCP_TOOL_PREFIX  tool-name prefix (default `winbit32`, matching the
 *                       deployed mcp.winbit32.com tool names).
 */

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { createNtMcpServer, DEFAULT_TOOL_PREFIX, SERVER_NAME, SERVER_VERSION } from './server.js';

const main = async (): Promise<void> => {
	const toolPrefix = process.env['NT_MCP_TOOL_PREFIX'] ?? DEFAULT_TOOL_PREFIX;
	const server = createNtMcpServer({ toolPrefix });
	await server.connect(new StdioServerTransport());
	console.error(`${SERVER_NAME} v${SERVER_VERSION} listening on stdio (tools: ${toolPrefix}_*)`);
};

main().catch((err: unknown) => {
	console.error(`${SERVER_NAME}: fatal`, err);
	process.exit(1);
});
