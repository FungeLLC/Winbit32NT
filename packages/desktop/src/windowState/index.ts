/**
 * @fileoverview The framework-free window-state model: reducer, action
 * creators, the pure window factory and selectors. Import from here (or the
 * package root) rather than the individual files.
 */

export {
	windowReducer,
	initialWindowManagerState,
	addWindow,
	closeWindow,
	minimizeWindow,
	restoreWindow,
	maximizeWindow,
	bringToFront,
	tileWindows,
	setWindowMenu,
	setContextMenu,
	setWindows,
	resetWindows,
} from './reducer.js';

export {
	createWindow,
	type CreateWindowOptions,
	type CreateWindowResult,
} from './windowFactory.js';

export {
	frontWindow,
	isFrontWindow,
	minimizedWindows,
	openWindowCount,
	getIndexedTitle,
} from './selectors.js';

export type {
	Point,
	WindowPlacement,
	WindowMenu,
	ProgramNode,
	WindowRuntime,
	WindowInstance,
	ContextMenuState,
	WindowManagerState,
	WindowAction,
} from './types.js';
