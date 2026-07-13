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
- **`@winbit32/sectools-core`** (landed): the first crypto-adjacent module —
  local, keyless BIP-39 phrase hygiene + Shamir secret sharing as pure functions
  and five command descriptors mirroring the live `winbit32_*` MCP tools.
- **`@winbit32/cosign-core`** (landed): the Cosigner protocol core —
  WB32COSIGN session codec, payload classification, the AES-GCM + deflate
  message envelope (v1 fallback preserved), pluggable transports, **`.wult`
  vault-share unwrap** (wallet-kit-compatible), and **ceremony scaffolding**
  (`pending_wasm` until Orchard FROST / DKLS WASM is mounted). Commands:
  `cosign_session_create`, `cosign_invite_parse`, `cosign_vault_load`,
  `cosign_vault_status`, `cosign_sign_start` / `_status` / `_abort`.
  Jul 2026: payloads may arrive URL-wrapped — the deployed initiators (Zcash
  Purse, Vault wizards) print QRs as `…/cosign.html[?skin=purse]#WB32COSIGN:…`
  so a phone camera opens the hosted companion page directly. `parseCosignQR`
  / `extractCosignPayload` unwrap that form via `unwrapCosignUrl`, and
  `cosignDeepLink` takes an optional `skin` (the `purse` skin dresses the
  hosted page pink; the future NT-native companion keeps Minesweeper grey
  unless the link says otherwise).
- **`@winbit32/wallet-bridge`** (landed): maps `@winbit32/wallet-kit`
  `createWalletKitToolDescriptors` onto the NT bus (`zec_*` / `xmr_*`
  scan/UTXO/broadcast). ROADMAP early high-value wallet ops; registered in
  `buildNtRegistry` so nt-mcp serves them as `winbit32_zec_*` /
  `winbit32_xmr_*`. Observe-only (view-key / signed-hex broadcast) — no
  fund movement without a pre-signed tx.
- **`apps/mcp` — `@winbit32/nt-mcp`** (landed): the headless agent transport —
  a stdio MCP server mounting the same bus (`winbit32_*` names by default),
  verified head-to-head against the deployed `mcp.winbit32.com`.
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
5. **Window chrome** (`shell/WindowManager.tsx`, `shell/MenuBar.tsx`,
   `shell/DialogBox.tsx`, `shell/geometry.ts`) — a **faithful port of the
   original WINBIT32 window system**: it emits the *same* DOM and class names
   (`.window-manager > .window-border > .window > (.title + .window-content)`,
   `.taskbar`, `.context-menu`, `.menubar`, `.dialog-border`) so
   `styles/desktop.css` — a straight port of the original `win3.css` +
   `scrollbar.css` — skins it exactly like before (`data-testid` hooks remain
   for the tests). Windows NT 3.51 / Program Manager era: a solid navy title bar
   that goes **white when inactive**, a **centred** title, a left `—`
   control-menu box (single-click = system menu, double-click = close), and — on
   the right, in the original's order — an **AI** agent button, a **?** help
   button (wired to the manager's `onHelp`) and **▼/▲** minimise/maximise. The AI
   button (the one modern mash-up) drops a panel of the window app's
   agent-callable commands (from `registry.list`), footed with **agent set-up
   info** (`agentSetup` prop: a docs link + a copyable `mcp.json` example). The
   control box / right-click menu is **keyboard-navigable** (first item focused
   on open, arrows rove, Enter activates, Escape closes) and carries the window
   actions **plus `Agent Access (MCP)…` and `Help`** — the same actions as the
   AI / `?` buttons, so everything in the title bar is reachable without a
   mouse (the AI-panel open state is lifted to the WindowManager for this).
   Frames **drag by the title text** and **resize from all four corners**, the
   grips showing the original's **little black corner marks** (the 29×29 outlined
   `.handle`s are siblings of `.window-frame` under `.window-border`;
   **`.window-frame { z-index: 1 }`** stacks the whole frame above the handles —
   same idea as `.dialog-box { z-index: 1000 }` vs decorative dialog corners —
   so only the outer 1px edges peek into the grey ring as grip stubs; pointer
   capture is try/catch-guarded because fast double-clicks can dispatch
   pointerdown after the pointer is gone, which threw NotFoundError);
   the title-bar buttons are 26px (content-box) so they fill the bar
   as the original's do; `auto` placement cascades 5px per window as the original
   did. DOM shape:
   `.window-border > (.window-frame > .window + …, .handle×4)`. **Chrome is
   frozen** after this stacking fix — no further theme reinterpretation. **Deep-linking**: the desktop manager (`openFromHash`, default on for
   `name === 'desktop'`) opens the program named by `location.hash` on mount
   (StrictMode-guarded by ref, like default programs) and on `hashchange`;
   hash slugs carry **no `.exe`** (`programHashSlug`: `#phunter` ↔
   `phunter.exe`; `findProgram` matches either form; `invisibleToHash` is
   honoured both ways). Double-click the title to maximise; minimised windows
   sit as **icons along the desktop foot** (the `.taskbar`, tucked *behind* open
   windows); plus a context menu, a desktop **background
   layer** (`children`), the composable `MenuBar`, the classic **`DialogBox`**
   modal (navy `.dialog-border` frame, always-navy title, default OK/Cancel,
   Enter/Escape/backdrop handling, decorative corner marks) and the original's
   **16px retro scrollbars** (silver bevelled thumb, arrow buttons, dithered
   track — scoped to `.winbit-desktop`). Window components get `run`
   (the bus). An integration test proves a
   window button and `toToolDescriptors` reach the same handler. The default
   theme ships at `@winbit32/desktop/desktop.css` (load the "Play" web font for
   the authentic face; a monospace fallback is fine).

98 desktop tests (state/manifest/hooks/brain/integration/geometry/menubar/
dialog/deep-link/control-menu).
React is a peer dep (`^18.2 || ^19`); jsdom + testing-library +
@vitejs/plugin-react for the React suites; vitest aliases `@winbit32/*` to
source.

## The demo (landed)

`apps/demo` — a runnable Vite app that mounts `<WindowManager>` with the
classic shake-down apps (proven first, exactly as the original WINBIT32 desktop
was) plus the first keyless-crypto apps, **SecTools** and **Phrase Hunter**:

- **Notepad** — textarea backed by isolated state (survives minimise). Menu
  drives the bus: `notepad_stats` (word count) and `clock_now` (insert
  date/time, i.e. one app calling another app's command). `File → New` opens a
  second instance.
- **Clock** — a live digital clock; "Read via command" fetches the time through
  `clock_now`, the same handler an agent calls.
- **Calculator** — button grid whose `=` runs `calc_evaluate`. The evaluator
  (`apps/calc/evaluate.ts`) is a safe, no-`eval` tokeniser → shunting-yard →
  RPN; 9 unit tests (precedence, parens, unary, decimals, ÷ glyphs, div-by-zero,
  malformed input).
- **Paint** — freehand canvas (pointer drawing inside a draggable/resizable
  frame — a real windowing stress-test); `paint_random_colour` on the bus.
- **Security Tools** (`sectools.exe`) — the first crypto-adjacent app: a
  two-tab (Phrase / Shamir) window whose buttons run the five
  `@winbit32/sectools-core` commands. Generate/Validate/Find-checksum-word call
  `phrase_*`; Split/Combine call `shamir_*`. Verified end-to-end in the browser:
  Generate → a valid 12-word phrase; Split `deadbeefcafe1234` (5, threshold 3) →
  Combine reconstructs it exactly; the title-bar **AI** button lists all five as
  agent commands. All local, keyless, offline.
- **Phrase Hunter** (`phunter.exe`) — the second Security-group app and the
  first WINBIT32 *app port*: recover a BIP-39 phrase missing ONE word. A thin
  caller of the single `phrase_hunt_missing` command (its own app family, not
  in the deployed-parity SecTools set). The original had three modes but only
  "missing word" worked; NT ships that one, done right. Because the core search
  is pure and fast (a fast-path checksum, ~100× quicker than re-validating each
  candidate — the difference between snappy and a 14-second freeze), there is
  no batching or progress bar: hunting all 12 positions of an 11-word stem is
  one synchronous call. Verified in the browser: an 11-word stem → 1,529 valid
  completions from 24,576 tries (12 × 2048); the AI button lists
  `phrase_hunt_missing`; the same command runs headless over MCP.
- **Cosigner** (`cosign.exe`) — Security-group flagship. Layout matches OG:
  Game/Help menu, LCD + smiley, Minesweeper board **measured to fill** the
  window (no persisted 9×9 fallback). **Smiley = Load Vault** (file picker →
  `cosign_vault_load`), never New Game. Game menu: New, Load Vault…, Session…,
  Parse Invitation…. Session/Parse are menu-only (no toolbar). Vault load
  unwraps `.wult`; ceremony start parks at `pending_wasm` until wallet-kit
  WASM is mounted — **this app cannot complete a co-sign yet**. QR camera
  scan and full MPC rounds are the remaining ceremony work.
- **Program Manager** — the shell/launcher (`progman.exe`): a classic menu bar
  (File / Help) over a **nested `WindowManager`** (the MDI workspace). Programs
  live in group *sub-windows* declared on the manifest node as `params.groups` —
  the demo ships an **Accessories** group (open: the classic apps) and a
  **Security** group (starts as a minimised `▦` icon along the workspace foot,
  the original Program Manager look) — each a real draggable / resizable /
  minimisable window (`ProgramGroup`, a port of the original `ProgGroup`). Its
  `.program-icon` tiles **open on click**, calling the *parent* desktop's `open`
  (handed down as a param) so apps launch on the main desktop, not inside the
  group. "About" opens the classic **`DialogBox`** (navy frame, OK). Program
  Manager opens by default at the original's 5,5, is `unCloseable` and
  `invisibleToHash`. **There are no desktop icons** — every app launches from
  here, the way the original did. Classic toy commands (`notepad_stats`,
  `clock_now`, `calc_evaluate`, `paint_random_colour`) are
  `agentExposed: false` so the AI panel matches ROADMAP tool priorities.

The whole manifest is registered with one `registerManifestCommands` call, so
every app's commands are simultaneously GUI buttons and MCP tools. Verified
in a real browser: Program Manager opens as the shell hosting the two program
groups (Accessories open, Security minimised to a `▦` icon that restores on
click); group icons launch apps on the *main* desktop; groups drag, resize
(showing the **16px retro scrollbars** when content overflows) and minimise.
Title bars carry `— … AI ? ▼ ▲` in the original's order, the active window
shows a navy title while the rest go white, dialogs render the original
`.dialog-border` chrome, app interiors match the original apps (white
Calculator grid, Courier Clock, plain Notepad), and there are no console
errors. Deep-linking verified live: `/#phunter` opens the Phrase Hunter on
load (one instance, StrictMode notwithstanding); the control menu lists
`Restore … Close · Agent Access (MCP)… · Help` with focus on the first item;
the AI panel foots with the MCP setup link + copyable `mcp.json` example.
256 tests pass; Vite build + `tsc -b` are clean.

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
- **Drag/resize via plain pointer events — no react-draggable/resizable.** The
  original leans on the deprecated `findDOMNode` (React 18 StrictMode warnings)
  and adds deps (react-draggable + react-resizable). NT keeps the same feel —
  drag by the title text, resize from all four corners — with `setPointerCapture`
  + a tiny tested `geometry.ts` (`clamp`/`clampPosition`/`resizeBox`/
  `resizeByCorner`); the chrome stays dependency-free and the maths is
  unit-testable even though pointer events are awkward in jsdom.
- **Apps compose their own `MenuBar`.** The menu is just UI an app renders
  (typed, click-away), not something the window model owns — keeps the core
  decoupled and lets each app declare its menu inline next to its handlers.
- **Theme is a straight port of the original `win3.css`, not a re-interpretation
  — "eternal 1994 with the features of today".** First cut drifted into a 95/2000
  look; a second cut re-drew NT 3.51 by hand and still missed. The fix was to
  stop re-interpreting and **translate the original directly**: the chrome emits
  the same DOM and class names as WINBIT32 (`.window-border`, `.window`, `.title`
  / `.title-text`, `.maxmin`, `.button`/`.close`/`.contextbutton`, `.taskbar`,
  `.context-menu`, `.menubar`/`.submenu`), and `styles/desktop.css` is a port of
  `src/styles/win3.css` — so it looks exactly like before (teal desktop, `#cdcdcd`
  frame, navy / inactive-white titles, centred titles, the `—` control box, ▼/▲
  triangles, outset/inset buttons, the "Play" font). The one deliberate
  anachronism — the mash-up the brief invited — is the title-bar **AI button**
  surfacing each window's MCP commands.
- **Program Manager is the launcher; the desktop holds nothing.** Per the brief
  ("I don't want to have to load things from the desktop"), apps open from a
  Program Manager window (click icons in a program *group*), not from desktop
  icons. It is `defaultOpen` + `unCloseable` — it is the shell. It hosts a
  **nested `WindowManager`** (proving the windowing recurses): program groups are
  sub-windows and group icons call the *parent* `open` so apps land on the main
  desktop. The demo ships two groups (Accessories open, Security minimised to a
  `▦` icon, as the original booted); drag-between-groups is a later polish.
- **Headless-first: agents drive commands, not windows.** Per the brief ("agents
  should be able to do everything headless"), the command bus is the whole agent
  surface — there is deliberately **no** "agent controls a specific live window"
  pattern. App state that an agent must reach is modelled as command
  input/output, not by reaching into a rendered component. The demo's handlers
  stay pure (calc/stats/clock/colour) so GUI↔MCP parity is honest and testable.
- **NT-MCP uses the SDK's low-level `Server`, not `McpServer`.** The high-level
  API wants tool schemas re-declared as zod shapes; the bus already owns both
  the wire schema (`paramsToJsonSchema`) and the validation
  (`assertCommandInput`, baked into every `toToolDescriptors` handler). Serving
  those directly through `ListTools`/`CallTool` handlers means the bus is the
  single source of truth — no second schema to drift. Tool failures return
  `isError` content (`unknown_tool`/`tool_failed`), never a dead server. The
  entry stays thin: `buildNtRegistry()` is the one place headless packages
  register; the `winbit32_` default prefix keeps names identical to the
  deployed server so head-to-head comparison is literal.
- **Every title-bar action has a keyboard path via the control menu.** The AI
  and `?` buttons are mouse targets; the `—` control box is a real `<button>`
  (Tab + Enter) whose menu is focus-managed (first item auto-focused, arrows
  rove, Escape closes) and carries `Agent Access (MCP)…` + `Help` alongside
  the window actions. One menu serves both the control box and right-click.
  The AI-panel open state lives in the WindowManager (single-open, keyed by
  windowId) so the menu item and the button toggle the same panel.
- **Deep links carry no `.exe`.** `#phunter.exe` reads as a dodgy download;
  the hash slug is `programHashSlug(progName)` (strip `.exe`) and the desktop
  opens from the hash on load + `hashchange` (`openFromHash`). `findProgram`
  already matched names with or without the suffix, so old `.exe` links keep
  working. The demo's `onHashChange` writes the slug; the hook's initial open
  is ref-guarded against StrictMode's double-mount (reuse alone can't dedupe —
  the second effect fires before the first open flushes into state).
- **The AI panel teaches set-up, not just surface.** `agentSetup` on the
  WindowManager (link + copyable `mcp.json` example) feeds the panel's foot;
  the repo also ships `.cursor/mcp.json` (→ `node apps/mcp/dist/main.js`) so
  opening this repo in Cursor offers the NT-MCP server directly (build first).
  Verified headless with raw JSON-RPC over stdio: initialize → tools/list (6
  tools) → phrase_generate → phrase_hunt_missing (1,529 candidates), no
  browser involved.
- **The Cosigner ports in phases; phase 1 is the keyless session plane.** The
  original `CosignerApp.jsx` is ~2,000 lines fusing session identity, envelope
  crypto, four transports, QR scanning, vault parsing and WASM MPC. NT splits
  it at the custody line: `@winbit32/cosign-core` carries everything that
  never touches key material (payload/session/envelope/transports — the parts
  that must stay **wire-compatible** with the deployed cosigner), and the MPC
  rounds + vault shares come later behind a provider seam (the WASM dependency
  is heavy and custody-bearing). The wire formats are the contract: the
  `WB32COSIGN:1:` QR codec, the v2 `base64(AES-256-GCM(deflate-raw([tag][payload])))`
  envelope with v1 fallback, the relay HTTP API and the `M:{part}:{total}:`
  manual chunk framing are all byte-identical to the original (regression
  suites port the original's test cases, plus a hand-crafted v1 envelope
  interop test).
- **cosign-core rides platform primitives only.** WebCrypto, `CompressionStream`,
  `BroadcastChannel` and `fetch` exist natively in browsers *and* Node ≥ 18, so
  the package has zero runtime deps and the same code runs headless (MCP) and
  in the demo. WebRTC is the one browser-only piece: `webRtcAvailable()` guards
  it and `createDefaultTransports` degrades to BroadcastChannel + relay under
  Node. The transports carry shared 429-aware exponential backoff
  (`RateLimitBackoff` honouring `Retry-After`) because the public relay rate
  limits and the signal poller (800ms) trips it whenever WebRTC can't connect.

## Toolchain notes

- Tabs, not spaces (`.editorconfig`).
- Node: the published `@winbit32/command-bus` runs anywhere (engines `>=18`),
  but the **dev toolchain needs Node ≥ 22.12** — Vite 8 loads its config through
  `rolldown`, which calls `util.styleText(['underline','gray'], …)`, an array
  form Node 21 rejects (`ERR_INVALID_ARG_VALUE`). Pinned via **`.nvmrc` (22)**;
  run `nvm use` before `npm test` / `npm run dev`. Vitest pinned at **3** for now
  (works fine; no reason to churn).
- `npm audit` shows the esbuild dev-server advisory via Vitest's Vite — it is
  **dev-tooling only**; the published `@winbit32/command-bus` has no deps.
- Workspaces are `packages/*` **and** `apps/*`. The demo runs on **Vite 8** +
  `@vitejs/plugin-react` 6 (Node 22), resolving `@winbit32/*` (and the theme
  CSS sub-path) to source via a Vite alias array — no build step to develop.
  Root `npm run dev` starts the demo; the calc evaluator test runs in the root
  vitest (`apps/*/src/**` is in the include glob).

## Next

1. **SecTools command modules** (phrase + Shamir — local, keyless) — **done**
   (`@winbit32/sectools-core` + the `sectools.exe` demo app). Five commands
   mirror the live `winbit32_*` tools; the UI↔MCP loop is verified in-browser
   (Generate/Validate + Shamir Split→Combine round-trip; AI button lists all
   five). Byte-compatible with `winbit32MCP` (same `shamirs-secret-sharing`).
   The NT-MCP entry stretch is **done** too: `apps/mcp` (`@winbit32/nt-mcp`)
   is a stdio MCP server — `buildNtRegistry()` registers the headless command
   surface, `tools/list` serves the bus's `paramsToJsonSchema` output directly
   (no zod re-declaration), `tools/call` runs the self-validating
   `toToolDescriptors` handlers, failures return `isError` content. Default
   `winbit32_` prefix = the deployed names; **head-to-head verified** against
   `mcp.winbit32.com` (local `shamir_split` shares reconstructed by the live
   `winbit32_shamir_combine`). 10 protocol tests drive the real server with
   the real MCP `Client` over `InMemoryTransport`.
2. **First app ports** — the **Phrase Hunter is done** (`phunter.exe` +
   `phrase_hunt_missing`, headless over MCP). **Cosigner session plane +
   vault load + ceremony scaffolding are done**: `@winbit32/cosign-core`
   (payload / session / envelope / transports / `.wult` unwrap /
   `pending_wasm` ceremony slots) + `cosign.exe` (board fills window, smiley
   = Load Vault, Game menu Session/Parse) + NT-MCP tools
   `winbit32_cosign_*`. **Next Cosigner work**: mount wallet-kit Orchard
   FROST / DKLS WASM so `cosign_sign_start` leaves `pending_wasm`, plus QR
   camera scan in the demo. (Live-window agent control was dropped by design —
   headless first; see decisions log.)
   Do **not** invent further window chrome after the `.window-frame` z-index
   stacking fix.
3. **Theme polish** — ship the CSS to `dist` at build time (a copy step) so
   published consumers get `@winbit32/desktop/desktop.css` without `src`.
4. **Program Manager (more groups)** — the nested MDI, minimise-to-group-icon,
   parent-open launching and **multiple groups** are **done** (demo boots like
   the original: Accessories open + Security as a minimised `▦` icon, groups
   declared as `params.groups` on the manifest node).
   Remaining: drag-between-groups.
5. **Wallet-kit bus bridge** — **done** (`@winbit32/wallet-bridge`): kit
   scanner/UTXO/broadcast tools as `CommandDescriptor`s on `nt-mcp`. Next
   wallet growth is payments accept/make once custody + Cosigner WASM can
   complete a spend.

## Port notes from OG (do NOT copy as-is)

Recorded from the OG 2.01 release pass (full write-up in WINBIT32
`ROADMAP.md` "NT port notes"):

- **NFPT Market — total rewrite, not a port.** Disabled in OG (the UI wasn't
  shippable). The buy/sell/mint logic already lives in `@winbit32/wallet-kit`
  (`src/nfpt/`, signer-agnostic); NT rebuilds only the storefront on the
  command bus (browse/buy/sell/mint as commands, the window as one caller).
- **Dash Privacy — rethink as an Orchard-style shielded-pool app.** OG ships
  a watch-only CoinJoin *denomination classifier* that cannot mix from a
  browser. Dash Platform v4 brings a shielded pool
  ([v4.0.0-rc.2](https://github.com/dashpay/platform/releases/tag/v4.0.0-rc.2))
  that matches our Zcash note/view-key model; build on that when it
  stabilises rather than porting the CoinJoin heuristics.
- **Boot splash.** OG reverted to its classic black/pulsing-logo splash; the
  teal NT-5.0-style 640×480 startup PNG belongs to THIS project and now sits
  at `apps/demo/public/winbit32-nt-splash.png`, ready for the demo's boot
  screen.
