# @winbit32/nt-mcp

The headless NT-MCP entry — a **stdio Model Context Protocol server** over the
Winbit32NT command bus. No React, no browser, no window manager: the same
command handlers the desktop's buttons run, served straight to agents.

This is the other half of the "PowerShell moment" demonstrated live: the
desktop demo proves *human transport* (GUI → bus), this entry proves *agent
transport* (MCP → the same bus). One implementation underneath.

## Run

```bash
npm run build -w @winbit32/nt-mcp   # or the root `npm run build`
npm run mcp                          # stdio MCP server on stdin/stdout
```

Point any MCP client at it, e.g. in an `mcpServers` config:

```json
{
	"winbit32-nt": {
		"command": "node",
		"args": ["/path/to/Winbit32NT/apps/mcp/dist/main.js"]
	}
}
```

This repo ships **`.cursor/mcp.json`** with exactly that (repo-relative), so
opening the repo in Cursor offers the `winbit32-nt` server once `dist/` is
built. The desktop demo's title-bar **AI panel** shows the same snippet with
a copy button.

The server also answers raw JSON-RPC over stdio (no client library needed) —
handy for smoke tests:

```bash
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  | node apps/mcp/dist/main.js
```

## Tool surface

`buildNtRegistry()` registers every command the NT core can run headless —
SecTools (BIP-39 + Shamir), Phrase Hunter, Cosigner session/vault/ceremony
park, and the **wallet-kit bridge** (ZEC/XMR view-key scans, UTXOs,
broadcast). All observe tools are local-or-scanner; Cosigner still parks
signing at `pending_wasm` until WASM mounts. Tool names take the `winbit32_`
prefix by default (override with `NT_MCP_TOOL_PREFIX`). The SecTools five are
name-for-name the deployed `mcp.winbit32.com` utility family:

`winbit32_phrase_validate` · `winbit32_phrase_complete` ·
`winbit32_phrase_generate` · `winbit32_shamir_split` ·
`winbit32_shamir_combine`

…plus `winbit32_phrase_hunt_missing`, `winbit32_cosign_*`, and
`winbit32_zec_*` / `winbit32_xmr_*` (from `@winbit32/wallet-bridge`).

**Verified head-to-head (Jun 2026):** shares split by this server were
reconstructed by the deployed `winbit32_shamir_combine` at
`mcp.winbit32.com/mcp` — byte-compatible output, identical tool names. The
one deliberate shape difference: the deployed `shamir_combine` takes
`shares: string[]`, the bus (flat primitives in v1) takes `sharesText`
(space/comma/newline-separated).

## How it works

- `server.ts` — `createNtMcpServer({ registry?, toolPrefix? })`: projects the
  bus once via `toToolDescriptors` (self-validating, throw-on-failure
  handlers), serves `tools/list` from the bus's own `paramsToJsonSchema`
  (types, required, enum, min/max — no zod re-declaration) and `tools/call`
  through the descriptor handler. Failures come back as `isError` content
  (`unknown_tool` / `tool_failed`), never a crashed server.
- `main.ts` — connects it to `StdioServerTransport`. Logs go to stderr;
  stdout is the protocol channel.

As more core packages land they register in `buildNtRegistry` and appear as
agent tools with no further MCP work — that is the point.

## Tests

`src/__tests__/server.test.ts` drives the real server with the real MCP
`Client` over `InMemoryTransport`: initialize handshake, `tools/list` (names
+ JSON Schema), `tools/call` (validate / generate→validate / Shamir
split→combine round-trip), bus-validator failures surfacing as `isError`,
unknown tools, custom prefixes and injected registries.
