# Winbit32NT — Project Outline

The clean, MIT, open-source rebuild of the Winbit32 desktop. Same retro UX,
new kernel. The forward plan and sequencing live in the original repo's
`ROADMAP.md`; this file is the NT-side working outline + decisions log.

## The one rule

> Anything an app can do must be expressible as a command an agent could call.

UI buttons and MCP tools call the same handler. Windows had its PowerShell
moment — every GUI action became a cmdlet and the GUI became one caller.
This is ours.

## Architecture

- **Monorepo**: Vite + npm workspaces. Vitest for tests, TypeScript for the
  kernel. No CRA, no react-app-rewired, no config-overrides surgery.
- **`@winbit32/command-bus`** (the core): the command registry every app
  registers onto. Framework-free, zero runtime deps.
- **`@winbit32/desktop`** (next): the window system — WindowManager,
  window/state contexts, MenuBar, programs registry — as its own package.
- **Apps**: copied out of the WINBIT32 monolith one at a time, improved only
  where cheap. Each ships a command module registered on the bus.
- **No doritokit in the core**: exchange/wallet sit behind
  `ExchangeProvider`/`WalletProvider`; providers load lazily.

## The command bus (landed)

`packages/command-bus`. A capability is one `CommandDescriptor`:

```
name        unprefixed, snake_case, unique (e.g. zec_scan_start)
title       short human title
description what + how — read by humans AND agents
params      flat map of primitives (string|number|integer|boolean),
            optionally enum/minimum/maximum/default
handler     (input) => JSON-able value; throw Error(message) to fail
            ── NT metadata (ignored by the MCP wire contract) ──
app         owning window id, e.g. cosign.exe (groups commands)
summary     one-line "what an agent does with THIS app" (AI button)
example     a worked invocation (docs / AI button)
agentExposed default true; human-play windows set false
custody     none | cosign | key (routing hint; not enforced here)
```

Two transports, one validator:

- **UI**: `registry.execute(name, input)` → `{ ok, value } | { ok, error }`.
  Never throws (React-friendly).
- **Agent**: `toToolDescriptors(registry)` → descriptors whose handlers
  validate then run and **throw** on failure (so an MCP host's try/catch
  makes its own error envelope).

Files: `types.ts` (contract), `validation.ts` (`assertCommandInput`,
`paramsToJsonSchema`, shared by both transports), `registry.ts`
(`createCommandRegistry`), `mcp.ts` (`toToolDescriptors`), `index.ts`.
34 tests across registry / validation / mcp / parity.

## Decisions log

- **Descriptor = superset of wallet-kit `KitToolDescriptor`.** Same field
  names and the same flat primitive `params`, so `winbit32MCP` mounts NT
  commands via its existing `registerWalletKitMcpTools` → `kitParamsToZodShape`
  path with zero host changes. This is the whole point of the "PowerShell
  moment": NT commands ARE MCP tools.
- **Four primitive param types only (v1).** The deployed host maps
  string/number/integer/boolean 1:1 to zod and JSON Schema; arrays/objects
  would silently break that mapping. `enum`/`min`/`max`/`default` are safe
  enrichments older hosts ignore but the in-bus validator + schema honour.
- **Zero runtime deps in the kernel.** Hand-rolled validation (the spec is
  small) keeps the package embeddable, matching the wallet-kit ethos.
- **`execute` never throws; the MCP handler does.** UI wants a result
  envelope; the MCP host wants a throwing handler it can wrap. One validator
  underneath guarantees the two paths agree (proven by `parity.test.ts`).
- **No module-level singleton registry.** `createCommandRegistry()` per
  session/test — state never leaks between callers (a recurring class of bug
  in the old monolith).
- **TypeScript, ESM, NodeNext.** `verbatimModuleSyntax` on; relative imports
  carry `.js` extensions so the build is correct for both Node ESM consumers
  (the MCP host) and bundlers (the desktop).
- **Custody is metadata, not enforcement.** The kernel records what a command
  touches; routing through cosign is the host's / UI's job.

## Toolchain notes

- Tabs, not spaces (`.editorconfig`).
- Node: engines `>=18`. This box runs Node 21.7.3, which the newest
  Vitest 4 / Vite 8 / rolldown exclude (`^20.19 || >=22.12`) — so we pin
  **Vitest 3** (esbuild-based) here. Move to Vitest 4 once on Node 20/22.
- `npm audit` shows the esbuild dev-server advisory via Vitest's Vite — it is
  **dev-tooling only**; the published `@winbit32/command-bus` has no deps.

## Next

1. `@winbit32/desktop` — port the window system (WindowManager + contexts +
   MenuBar + programs registry) as a package; wire the bus in so menu/button
   handlers call `registry.execute`.
2. First app ports: Cosigner (self-contained, proven standalone) + one
   trivial app; each registers its commands on the bus.
3. SecTools utilities as the first real command modules (phrase + Shamir —
   local, keyless) to mirror the live `winbit32_*` tools and validate the
   end-to-end UI↔MCP loop against `winbit32MCP`.
