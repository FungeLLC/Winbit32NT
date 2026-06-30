# @winbit32/desktop

The Winbit32NT window system — the retro desktop, rebuilt clean.

A tidied port of the original WINBIT32 `win/` system, in three layers:

1. **Window-state model** (landed) — a pure, framework-free reducer + window
   factory + selectors. No React, no DOM, no localStorage. Fully unit-tested.
2. **App manifest + command-bus binding** (landed) — a typed `programs` tree
   where each window declares its `commands`, registered on
   [`@winbit32/command-bus`](../command-bus) so the desktop and an MCP agent
   share one implementation.
3. **React state layer** (landed) — the per-window content store and the
   isolated-state hooks (`useIsolatedState`, `useIsolatedReducer`,
   `useIsolatedRef`, `useArrayState`) every window/app builds on, plus the
   `DesktopStateProvider` that supplies them.
4. **WindowManager brain** (landed) — `useWindowManager`: open / close /
   focus / minimise / maximise / tile / context-menu, default-program
   opening, and the global open-window event. App coupling (vault scoping) is
   replaced by `onWindowOpen` / `onWindowClose` lifecycle callbacks.
5. **Window chrome** (landed) — the presentational `WindowManager` component:
   draggable / resizable window frames (plain pointer events, no
   `react-draggable`/`findDOMNode`), double-click-to-maximise, a taskbar, a
   context menu, a desktop background layer for launcher icons, and the
   composable `MenuBar`. A default retro theme ships at
   `@winbit32/desktop/desktop.css`; everything works unstyled too (`wb-*`
   class hooks).

## Window-state model

```ts
import {
	windowReducer,
	initialWindowManagerState,
	createWindow,
	addWindow,
	bringToFront,
	frontWindow,
} from '@winbit32/desktop';

let state = initialWindowManagerState;

// Open a window from a program node (pure factory: fresh id + next z-index).
const { window } = createWindow(
	{ progName: 'cosign.exe', title: 'Cosigner', icon: '🤝' },
	{ highestZIndex: state.highestZIndex },
);
state = windowReducer(state, addWindow(window));

// Focus it; query the frontmost window.
state = windowReducer(state, bringToFront(window.windowId));
frontWindow(state); // -> the Cosigner window
```

The reducer is **pure and total** — unknown actions return the same state
reference, and no action mutates its input. Minimised/closed sets and indexed
titles are **derived by selectors** (`minimizedWindows`, `frontWindow`,
`getIndexedTitle`), not stored, removing the old redundant bookkeeping.

## App manifest ↔ command bus

A `Program` is a window-model `ProgramNode` that also declares the
agent-callable `commands` for its window. Registering a manifest wires the
whole desktop into the command bus in one call:

```ts
import { createCommandRegistry, toToolDescriptors } from '@winbit32/command-bus';
import { registerManifestCommands } from '@winbit32/desktop';

const bus = createCommandRegistry();
registerManifestCommands(bus, manifest); // each command.app defaults to its progName

bus.list({ app: 'sectools.exe' }); // what the AI titlebar button shows for that window
await bus.execute('phrase_validate', { phrase }); // the UI path
toToolDescriptors(bus);            // the MCP path — same handlers
```

Also exported: `findProgram`, `flattenPrograms`, `programCommands`,
`collectCommands`.

## Isolated per-window state

Window content survives minimise/restore (which remount the React subtree).
Wrap the tree in `DesktopStateProvider` and use the isolated hooks, each keyed
by `(windowId, key)`:

```tsx
import { DesktopStateProvider, useIsolatedState } from '@winbit32/desktop';

const NameField = ({ windowId }: { windowId: string }) => {
	const [name, setName] = useIsolatedState(windowId, 'name', '');
	return <input value={name} onChange={(e) => setName(e.target.value)} />;
};

// <DesktopStateProvider> … your desktop … </DesktopStateProvider>
```

`useIsolatedState`'s setter keeps the original `(value | updater,
setAsFunction?, force?)` signature, so ported apps behave identically. Also
available: `useIsolatedReducer` (with thunks), `useIsolatedRef`,
`useArrayState`. `lodash/merge` is gone — content merges via the local
zero-dep `deepMerge`.

## WindowManager brain

`useWindowManager` drives a desktop's windows. The old vault-scope cleanup
imports are gone — apps hook `onWindowOpen` / `onWindowClose` instead:

```tsx
import { DesktopStateProvider, useWindowManager, requestOpenWindow } from '@winbit32/desktop';

const Desktop = () => {
	const wm = useWindowManager({
		programs: manifest,
		onWindowClose: (w) => releaseVaultScope(w.windowId), // app concern, not core
		onHashChange: (progName) => { location.hash = progName; },
	});
	wm.open('cosign.exe');          // open (menu/button path)
	wm.open('cosign.exe', { reuse: true }); // focus if already open (hash/event path)
	return /* render wm.windows / wm.minimized / wm.front */ null;
};

// From anywhere in the tree (no manager handle needed):
requestOpenWindow('cosign.exe');
```

`useWindowManager` must be used within a `DesktopStateProvider`.

## Rendering a desktop

The `WindowManager` component renders the brain. Window components receive
`run` — the command bus — so a button runs the exact command an agent calls:

```tsx
import { createCommandRegistry } from '@winbit32/command-bus';
import {
	DesktopStateProvider,
	WindowManager,
	registerManifestCommands,
	type WindowComponentProps,
} from '@winbit32/desktop';

const Cosigner = ({ run, window }: WindowComponentProps) => (
	<button onClick={() => run('cosign_start', {})}>Start ceremony</button>
);

const manifest = [
	{ progName: 'cosign.exe', title: 'Cosigner', icon: '🤝', defaultOpen: true,
	  component: Cosigner,
	  commands: [{ name: 'cosign_start', title: 'Start', description: '…', params: {}, handler: startCeremony }] },
];

const bus = createCommandRegistry();
registerManifestCommands(bus, manifest);

const App = () => (
	<DesktopStateProvider>
		<WindowManager programs={manifest} registry={bus} />
	</DesktopStateProvider>
);
```

The same `cosign_start` is now (a) a button in the window, and (b) an MCP tool
via `toToolDescriptors(bus)` — one handler, two callers. That's the point.

### Chrome & theming

- **Drag** a window by its title bar; **resize** from the bottom-right handle;
  **double-click** the title bar to maximise/restore. Geometry maths lives in
  `geometry.ts` (`clamp`, `clampPosition`, `resizeBox`) and is unit-tested —
  pointer wiring stays thin. Windows clamp to the desktop bounds.
- **`MenuBar`** is a typed, self-contained drop-down strip an app composes at
  the top of its content (closes on click-away):

```tsx
import { MenuBar, type MenuDef } from '@winbit32/desktop';

const menu: MenuDef[] = [
	{ label: 'File', items: [{ label: 'New', onSelect: () => run('notepad_new', {}) }, { separator: true }, { label: 'Exit', onSelect: window.close }] },
];
// <MenuBar menu={menu} />
```

- **Launcher icons / wallpaper** go in `WindowManager`'s `children` (rendered
  behind the windows); a `.wb-deskicon` style ships in the theme.
- **Theme**: `import '@winbit32/desktop/desktop.css';` for the Win95-flavoured
  skin, or style the `wb-*` hooks yourself.

### What changed from the original

- Pure reducer; focus promotion computed in-reducer (no thunks).
- DOM/side-effects (wait cursor, URL hash) and app coupling (vault-scope
  registration) lifted out of the window factory — they belong to the React
  shell and app lifecycle hooks.
- Dead localStorage persistence dropped.
- Unified `windowId` (the old `id`/`windowId` duplication is gone).
- TypeScript throughout.

## Develop

From the monorepo root: `npm test`, `npm run typecheck`, `npm run build`.

## Licence

MIT.
