/**
 * @fileoverview Pure selectors over {@link WindowManagerState}. The old
 * `minimizedWindows`/`closedWindows` arrays are derived here instead of being
 * stored, and `getIndexedTitle` is ported verbatim from `win/includes/utils`.
 */

import type { WindowInstance, WindowManagerState } from './types.js';

/** The visible (non-minimised) window with the highest z-index, or null. */
export const frontWindow = (state: WindowManagerState): WindowInstance | null => {
	let top: WindowInstance | null = null;
	for (const w of state.windows) {
		if (w.minimized) continue;
		if (top === null || w.zIndex >= top.zIndex) top = w;
	}
	return top;
};

/** Is `windowId` the frontmost visible window? */
export const isFrontWindow = (state: WindowManagerState, windowId: string): boolean =>
	frontWindow(state)?.windowId === windowId;

/** All minimised windows (for the taskbar). */
export const minimizedWindows = (state: WindowManagerState): WindowInstance[] =>
	state.windows.filter((w) => w.minimized);

/** Count of open windows. */
export const openWindowCount = (state: WindowManagerState): number => state.windows.length;

const SUPERSCRIPT: Record<string, string> = {
	'0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
	'5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
};

const toSuperscript = (n: number): string =>
	String(n)
		.split('')
		.map((d) => SUPERSCRIPT[d] ?? d)
		.join('');

/**
 * Append a superscript index to a title when more than one instance of the
 * same program is open (e.g. two "Cosigner" windows become Cosigner, Cosigner²).
 * Ported from `win/includes/utils.getIndexedTitle`.
 */
export const getIndexedTitle = (
	baseTitle: string,
	progName: string | undefined,
	windows: WindowInstance[],
	currentWindowId: string,
): string => {
	if (!windows || !progName) return baseTitle;

	const sameProg = windows.filter((w) => w.progName === progName);
	if (sameProg.length <= 1) return baseTitle;

	const sorted = [...sameProg].sort((a, b) => a.windowId.localeCompare(b.windowId));
	const index = sorted.findIndex((w) => w.windowId === currentWindowId);
	if (index === -1) return baseTitle;

	// Faithful to the original: every instance is numbered once duplicates
	// exist (Cosigner¹, Cosigner², …), not just the second onward.
	return `${baseTitle}${toSuperscript(index + 1)}`;
};
