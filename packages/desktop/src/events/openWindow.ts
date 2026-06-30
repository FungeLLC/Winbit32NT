/**
 * @fileoverview Cross-tree "open a window" bridge. Lets any component (deep
 * activity-log rows, help links, …) ask the desktop to open a top-level
 * window without a direct handle to the manager. Ported from WINBIT32's
 * `openWindowEvent`; the desktop's `useWindowManager` listens for it.
 */

/** Event name for both the global dispatch and the desktop-side listener. */
export const OPEN_WINDOW_EVENT = 'winbit32:open-window';

/** Detail payload carried by the open-window event. */
export interface OpenWindowEventDetail {
	/** The `progName` registered in the manifest (e.g. `cosign.exe`). */
	readonly progName: string;
	/** Optional metadata forwarded to the opening window. */
	readonly metadata?: Record<string, unknown>;
}

/**
 * Request that the desktop open a top-level window. Safe to call anywhere —
 * a no-op when `window` is undefined (SSR / tests without a DOM).
 */
export const requestOpenWindow = (
	progName: string,
	metadata?: Record<string, unknown>,
): void => {
	if (typeof window === 'undefined' || !progName) return;
	const detail: OpenWindowEventDetail = metadata ? { progName, metadata } : { progName };
	window.dispatchEvent(new CustomEvent<OpenWindowEventDetail>(OPEN_WINDOW_EVENT, { detail }));
};
