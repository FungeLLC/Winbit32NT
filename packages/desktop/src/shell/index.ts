/**
 * @fileoverview The desktop shell: the WindowManager brain (hook). The
 * presentational window chrome (WindowManager component, window borders,
 * taskbar, menus) builds on this next.
 */

export {
	useWindowManager,
	type ContextMenuAction,
	type WindowLifecycle,
	type UseWindowManagerOptions,
	type OpenOptions,
	type WindowManagerApi,
} from './useWindowManager.js';
