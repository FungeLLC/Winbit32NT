/**
 * @fileoverview The window-state model types — framework-free.
 *
 * This is the tidied core of the original WINBIT32 window system: the same
 * window semantics (open / close / minimise / maximise / focus / tile), but
 * a pure data model with no React, no DOM and no localStorage. The React
 * shell (added later) wraps this with `useReducer` and owns the side-effects
 * (cursor, hash, lifecycle hooks) the old `createNewWindow` tangled in.
 */

/** A screen point in CSS pixels. */
export interface Point {
	x: number;
	y: number;
}

/**
 * Where and how big a window opens. `x`/`y` may be `'auto'` for cascade
 * placement, which the React layer resolves against the live DOM — the model
 * just carries the request.
 */
export interface WindowPlacement {
	x: number | 'auto';
	y: number | 'auto';
	width: number;
	height: number;
	/** Optional small-viewport overrides. */
	smWidth?: number;
	smHeight?: number;
}

/** A window's menu definition — opaque to the model; the UI interprets it. */
export type WindowMenu = unknown;

/**
 * A program node from an app manifest: the static description of a window
 * (what `programs.js` holds today). Left open with an index signature so an
 * app's own fields ride along untouched during the migration, while the
 * well-known ones are typed. `commands` is added by the manifest module.
 */
export interface ProgramNode {
	/** Unique launcher id, e.g. `cosign.exe`. */
	progName: string;
	title: string;
	icon?: string;
	titleNote?: string;
	initialPosition?: WindowPlacement;
	defaultOpen?: boolean;
	maximized?: boolean;
	minimized?: boolean;
	unCloseable?: boolean;
	invisibleToHash?: boolean;
	hideInToolbar?: boolean;
	isContainer?: boolean;
	/** A menu/launch-only stub with no renderable component. */
	menuOnly?: boolean;
	/** Nested launchers (a container's programs). */
	programs?: ProgramNode[];
	[key: string]: unknown;
}

/** Runtime state the model layers on top of a {@link ProgramNode} when open. */
export interface WindowRuntime {
	windowId: string;
	zIndex: number;
	minimized: boolean;
	maximized: boolean;
	metadata: Record<string, unknown>;
	menu?: WindowMenu;
}

/** A live window: its program node plus runtime state. */
export type WindowInstance = ProgramNode & WindowRuntime;

/** Context-menu state for one WindowManager. */
export interface ContextMenuState {
	visible: boolean;
	position: Point;
	windowId: string | null;
}

/** The full reducer state for one WindowManager instance. */
export interface WindowManagerState {
	windows: WindowInstance[];
	highestZIndex: number;
	/** Focus order by windowId, most-recently-focused last. */
	focusHistory: string[];
	contextMenu: ContextMenuState;
}

/** Every action the {@link "./reducer".windowReducer} understands. */
export type WindowAction =
	| { type: 'ADD_WINDOW'; window: WindowInstance }
	| { type: 'CLOSE_WINDOW'; windowId: string }
	| { type: 'MINIMIZE_WINDOW'; windowId: string }
	| { type: 'RESTORE_WINDOW'; windowId: string }
	| { type: 'MAXIMIZE_WINDOW'; windowId: string }
	| { type: 'BRING_TO_FRONT'; windowId: string }
	| { type: 'TILE_WINDOWS' }
	| { type: 'SET_WINDOW_MENU'; windowId: string; menu: WindowMenu }
	| { type: 'SET_CONTEXT_MENU'; contextMenu: ContextMenuState }
	| { type: 'SET_WINDOWS'; windows: WindowInstance[] }
	| { type: 'RESET' };
