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
- **`@winbit32/desktop`** (landed): the window system — pure window-state
  model, app manifest bound to the bus, React state layer, the WindowManager
  brain + a minimal rendering component — as its own package.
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

## The desktop (landed)

`packages/desktop`, a tidied TS port of WINBIT32's `win/` system in five
layers (each its own commit, all tested):

1. **Window-state model** (`windowState/`) — pure reducer + action creators,
   pure window factory, selectors. No React/DOM/localStorage. The old
   `minimizedWindows`/`closedWindows` arrays and dead persistence are gone;
   `id`/`windowId` unified. Total reducer (unknown actions no-op).
2. **App manifest** (`manifest/`) — a `Program` is a `ProgramNode` that also
   declares its window's `commands`. `registerManifestCommands(bus, manifest)`
   registers them all (each `command.app` defaulting to its `progName`), so a
   window's actions are UI-callable, MCP-mountable and per-window enumerable.
3. **React state layer** (`state/`) — the WindowData content store (survives
   minimise/restore), ref-backed StateSetter maps, `DesktopStateProvider`, and
   the isolated hooks (`useIsolatedState/Reducer/Ref`, `useArrayState`).
   `lodash/merge` → local `deepMerge`.
4. **WindowManager brain** (`shell/useWindowManager.ts`) — open/close/focus/
   minimise/maximise/tile/context-menu + default-open + the global
   `requestOpenWindow` event. Vault coupling replaced by `onWindowOpen`/
   `onWindowClose` lifecycle callbacks.
5. **Window chrome** (`shell/WindowManager.tsx`) — minimal, self-contained
   (inline layout + `wb-*` class hooks): frames, taskbar, context menu. Window
   components get `run` (the bus). An integration test proves a window button
   and `toToolDescriptors` reach the same handler.

69 desktop tests (state/manifest/hooks/brain/integration). React is a peer dep
(`^18.2 || ^19`); jsdom + testing-library + @vitejs/plugin-react for the React
suites; vitest aliases `@winbit32/*` to source.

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
- **Desktop core depends on no app.** The original WindowManager imported vault
  cleanup from `services/vultisig`. NT replaces that with `onWindowOpen`/
  `onWindowClose` lifecycle callbacks — apps do their own cleanup; the core
  stays app-agnostic and the dependency arrow points the right way.
- **Manifest stays React-free.** `Program` types live without React; a
  window's `component` rides the `ProgramNode` index signature and is read
  (typed) by the shell. So `registerManifestCommands` works headless (an MCP
  build needs no React).
- **Window factory is pure; side-effects live in the shell.** The wait cursor
  and URL hash that the old `createNewWindow` tangled in are the React layer's
  job, keeping the factory testable.
- **Chrome is minimal + dependency-light first.** The component renders/behaves
  correctly with inline layout and class hooks; drag/resize
  (react-draggable/resizable) come as an enhancement, not a blocker.

## Toolchain notes

- Tabs, not spaces (`.editorconfig`).
- Node: engines `>=18`. Dev box now on **Node 22.23.1**. Vitest pinned at **3**
  for now (works fine; no reason to churn); Vitest 4 is unblocked by Node 22
  whenever we want it.
- `npm audit` shows the esbuild dev-server advisory via Vitest's Vite — it is
  **dev-tooling only**; the published `@winbit32/command-bus` has no deps.

## Next

1. **Window chrome polish** — drag (react-draggable) + resize
   (react-resizable), MenuBar rendering, and a default retro stylesheet for the
   `wb-*` hooks. The brain/contracts are already in place.
2. **Runnable demo** — a tiny Vite app mounting `<WindowManager>` with a couple
   of apps so the desktop can be clicked (the loop is already proven by tests).
3. **First app ports** — Cosigner (self-contained, proven standalone) + one
   trivial app; each registers its commands on the bus.
4. **SecTools command modules** (phrase + Shamir — local, keyless) to mirror
   the live `winbit32_*` tools and validate the end-to-end UI↔MCP loop against
   `winbit32MCP`.
