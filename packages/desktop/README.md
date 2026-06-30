# @winbit32/desktop

The Winbit32NT window system — the retro desktop, rebuilt clean.

A tidied port of the original WINBIT32 `win/` system, in three layers:

1. **Window-state model** (landed) — a pure, framework-free reducer + window
   factory + selectors. No React, no DOM, no localStorage. Fully unit-tested.
2. **App manifest + command-bus binding** (next) — a typed `programs` tree
   where each window declares its `commands`, registered on
   [`@winbit32/command-bus`](../command-bus) so the desktop and an MCP agent
   share one implementation.
3. **React desktop shell** (next) — `WindowManager` and the window chrome,
   decoupled from app-specific services (vault scoping etc. become lifecycle
   hooks, not imports).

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
