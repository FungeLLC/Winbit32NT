import { describe, expect, it } from 'vitest';

import {
	addWindow,
	bringToFront,
	closeWindow,
	initialWindowManagerState,
	maximizeWindow,
	minimizeWindow,
	restoreWindow,
	setContextMenu,
	tileWindows,
	windowReducer,
} from '../reducer.js';
import type { WindowInstance, WindowManagerState } from '../types.js';

const win = (over: Partial<WindowInstance> & { windowId: string }): WindowInstance => ({
	progName: `${over.windowId}.exe`,
	title: over.windowId,
	zIndex: 1,
	minimized: false,
	maximized: false,
	metadata: {},
	...over,
});

/** A manager with windows a(z1) and b(z2); b is frontmost. */
const twoWindows = (): WindowManagerState => {
	let state = initialWindowManagerState;
	state = windowReducer(state, addWindow(win({ windowId: 'a', zIndex: 1 })));
	state = windowReducer(state, addWindow(win({ windowId: 'b', zIndex: 2 })));
	return state;
};

describe('windowReducer — basics', () => {
	it('returns the same state for an unknown action (total, no throw)', () => {
		const state = twoWindows();
		// @ts-expect-error deliberately invalid action
		expect(windowReducer(state, { type: 'NOPE' })).toBe(state);
	});

	it('ADD_WINDOW appends, tracks highestZIndex and focus', () => {
		const state = twoWindows();
		expect(state.windows.map((w) => w.windowId)).toEqual(['a', 'b']);
		expect(state.highestZIndex).toBe(2);
		expect(state.focusHistory).toEqual(['a', 'b']);
	});

	it('ADD_WINDOW of a minimised window does not record focus', () => {
		const state = windowReducer(
			initialWindowManagerState,
			addWindow(win({ windowId: 'm', minimized: true, zIndex: 0 })),
		);
		expect(state.focusHistory).toEqual([]);
	});
});

describe('windowReducer — close', () => {
	it('removes the window and its focus entry', () => {
		const state = windowReducer(twoWindows(), closeWindow('a'));
		expect(state.windows.map((w) => w.windowId)).toEqual(['b']);
		expect(state.focusHistory).toEqual(['b']);
	});

	it('refuses to close an unCloseable window (same state ref)', () => {
		let state = windowReducer(twoWindows(), addWindow(win({ windowId: 'c', unCloseable: true, zIndex: 3 })));
		const after = windowReducer(state, closeWindow('c'));
		expect(after).toBe(state);
	});

	it('ignores closing a non-existent window', () => {
		const state = twoWindows();
		expect(windowReducer(state, closeWindow('zzz'))).toBe(state);
	});
});

describe('windowReducer — focus / z-index', () => {
	it('BRING_TO_FRONT promotes a back window above the rest', () => {
		const state = windowReducer(twoWindows(), bringToFront('a'));
		const a = state.windows.find((w) => w.windowId === 'a')!;
		expect(a.zIndex).toBe(3);
		expect(state.highestZIndex).toBe(3);
		expect(state.focusHistory).toEqual(['b', 'a']);
	});

	it('BRING_TO_FRONT is a no-op when already frontmost', () => {
		const state = twoWindows();
		expect(windowReducer(state, bringToFront('b'))).toBe(state);
	});

	it('dismisses an open context menu when promoting', () => {
		let state = windowReducer(twoWindows(), setContextMenu({ visible: true, position: { x: 1, y: 2 }, windowId: 'a' }));
		state = windowReducer(state, bringToFront('a'));
		expect(state.contextMenu.visible).toBe(false);
	});
});

describe('windowReducer — minimise / restore / maximise / tile', () => {
	it('MINIMIZE hides, drops z to 0 and clears focus entry', () => {
		const state = windowReducer(twoWindows(), minimizeWindow('b'));
		const b = state.windows.find((w) => w.windowId === 'b')!;
		expect(b.minimized).toBe(true);
		expect(b.maximized).toBe(false);
		expect(b.zIndex).toBe(0);
		expect(state.focusHistory).toEqual(['a']);
	});

	it('RESTORE un-hides and promotes to front', () => {
		let state = windowReducer(twoWindows(), minimizeWindow('a'));
		state = windowReducer(state, restoreWindow('a'));
		const a = state.windows.find((w) => w.windowId === 'a')!;
		expect(a.minimized).toBe(false);
		expect(a.zIndex).toBe(state.highestZIndex);
		expect(state.focusHistory.at(-1)).toBe('a');
	});

	it('MAXIMIZE sets maximized and brings to front', () => {
		const state = windowReducer(twoWindows(), maximizeWindow('a'));
		const a = state.windows.find((w) => w.windowId === 'a')!;
		expect(a.maximized).toBe(true);
		expect(a.zIndex).toBe(state.highestZIndex);
	});

	it('TILE clears maximized on all windows', () => {
		let state = windowReducer(twoWindows(), maximizeWindow('a'));
		state = windowReducer(state, tileWindows());
		expect(state.windows.every((w) => !w.maximized)).toBe(true);
	});
});

describe('windowReducer — immutability', () => {
	it('never mutates the previous state or its windows', () => {
		const state = twoWindows();
		const snapshot = JSON.stringify(state);
		windowReducer(state, minimizeWindow('a'));
		windowReducer(state, closeWindow('b'));
		windowReducer(state, maximizeWindow('a'));
		expect(JSON.stringify(state)).toBe(snapshot);
	});
});
