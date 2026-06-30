/**
 * @fileoverview The pure window reducer + action creators.
 *
 * A faithful, tidied port of WINBIT32's `WindowManagerReducer` /
 * `WindowManagerActions`: same observable behaviour, but pure and total
 * (unknown actions return state unchanged rather than logging), with focus
 * promotion computed in-reducer instead of in thunks. Minimised/closed sets
 * are derived by selectors, not stored — the old redundant arrays are gone.
 */

import type {
	ContextMenuState,
	WindowAction,
	WindowInstance,
	WindowManagerState,
	WindowMenu,
} from './types.js';

/** The empty state for a fresh WindowManager. */
export const initialWindowManagerState: WindowManagerState = {
	windows: [],
	highestZIndex: 1,
	focusHistory: [],
	contextMenu: { visible: false, position: { x: 0, y: 0 }, windowId: null },
};

/** Apply `fn` to the window with `windowId`, leaving the rest untouched. */
const mapWindow = (
	windows: WindowInstance[],
	windowId: string,
	fn: (window: WindowInstance) => WindowInstance,
): WindowInstance[] => windows.map((w) => (w.windowId === windowId ? fn(w) : w));

/** Move `windowId` to the end of the focus order (deduped). */
const pushFocus = (history: string[], windowId: string): string[] => [
	...history.filter((id) => id !== windowId),
	windowId,
];

/**
 * Promote a window to the front: bump its z-index above all others, un-hide
 * it, record focus and dismiss any open context menu. A no-op (same state
 * reference) when the window is already frontmost and visible.
 */
const promoteToFront = (
	state: WindowManagerState,
	windowId: string,
): WindowManagerState => {
	const target = state.windows.find((w) => w.windowId === windowId);
	if (!target) return state;
	if (target.zIndex === state.highestZIndex && !target.minimized) return state;

	const newZIndex = state.highestZIndex + 1;
	return {
		...state,
		windows: mapWindow(state.windows, windowId, (w) => ({
			...w,
			zIndex: newZIndex,
			minimized: false,
		})),
		highestZIndex: newZIndex,
		focusHistory: pushFocus(state.focusHistory, windowId),
		contextMenu: state.contextMenu.visible
			? { ...state.contextMenu, visible: false }
			: state.contextMenu,
	};
};

/** The window reducer. Pure and total. */
export const windowReducer = (
	state: WindowManagerState,
	action: WindowAction,
): WindowManagerState => {
	switch (action.type) {
		case 'ADD_WINDOW': {
			const { window } = action;
			return {
				...state,
				windows: [...state.windows, window],
				highestZIndex: Math.max(state.highestZIndex, window.zIndex),
				focusHistory: window.minimized
					? state.focusHistory
					: pushFocus(state.focusHistory, window.windowId),
			};
		}

		case 'CLOSE_WINDOW': {
			const target = state.windows.find((w) => w.windowId === action.windowId);
			if (!target || target.unCloseable) return state;
			return {
				...state,
				windows: state.windows.filter((w) => w.windowId !== action.windowId),
				focusHistory: state.focusHistory.filter((id) => id !== action.windowId),
			};
		}

		case 'MINIMIZE_WINDOW':
			return {
				...state,
				windows: mapWindow(state.windows, action.windowId, (w) => ({
					...w,
					minimized: true,
					maximized: false,
					zIndex: 0,
				})),
				focusHistory: state.focusHistory.filter((id) => id !== action.windowId),
			};

		case 'RESTORE_WINDOW': {
			const shown: WindowManagerState = {
				...state,
				windows: mapWindow(state.windows, action.windowId, (w) => ({
					...w,
					minimized: false,
					maximized: false,
				})),
			};
			return promoteToFront(shown, action.windowId);
		}

		case 'MAXIMIZE_WINDOW': {
			const promoted = promoteToFront(state, action.windowId);
			return {
				...promoted,
				windows: mapWindow(promoted.windows, action.windowId, (w) => ({
					...w,
					maximized: true,
					minimized: false,
				})),
			};
		}

		case 'BRING_TO_FRONT':
			return promoteToFront(state, action.windowId);

		case 'TILE_WINDOWS':
			return {
				...state,
				windows: state.windows.map((w) => ({ ...w, maximized: false })),
			};

		case 'SET_WINDOW_MENU':
			return {
				...state,
				windows: mapWindow(state.windows, action.windowId, (w) => ({
					...w,
					menu: action.menu,
				})),
			};

		case 'SET_CONTEXT_MENU':
			return { ...state, contextMenu: action.contextMenu };

		case 'SET_WINDOWS':
			return { ...state, windows: action.windows };

		case 'RESET':
			return initialWindowManagerState;

		default:
			return state;
	}
};

// ── Action creators (prefer these over hand-built action objects) ──────

export const addWindow = (window: WindowInstance): WindowAction => ({ type: 'ADD_WINDOW', window });
export const closeWindow = (windowId: string): WindowAction => ({ type: 'CLOSE_WINDOW', windowId });
export const minimizeWindow = (windowId: string): WindowAction => ({ type: 'MINIMIZE_WINDOW', windowId });
export const restoreWindow = (windowId: string): WindowAction => ({ type: 'RESTORE_WINDOW', windowId });
export const maximizeWindow = (windowId: string): WindowAction => ({ type: 'MAXIMIZE_WINDOW', windowId });
export const bringToFront = (windowId: string): WindowAction => ({ type: 'BRING_TO_FRONT', windowId });
export const tileWindows = (): WindowAction => ({ type: 'TILE_WINDOWS' });
export const setWindowMenu = (windowId: string, menu: WindowMenu): WindowAction => ({ type: 'SET_WINDOW_MENU', windowId, menu });
export const setContextMenu = (contextMenu: ContextMenuState): WindowAction => ({ type: 'SET_CONTEXT_MENU', contextMenu });
export const setWindows = (windows: WindowInstance[]): WindowAction => ({ type: 'SET_WINDOWS', windows });
export const resetWindows = (): WindowAction => ({ type: 'RESET' });
