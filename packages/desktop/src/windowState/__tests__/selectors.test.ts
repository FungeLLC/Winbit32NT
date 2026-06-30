import { describe, expect, it } from 'vitest';

import {
	frontWindow,
	getIndexedTitle,
	isFrontWindow,
	minimizedWindows,
	openWindowCount,
} from '../selectors.js';
import { addWindow, initialWindowManagerState, minimizeWindow, windowReducer } from '../reducer.js';
import type { WindowInstance, WindowManagerState } from '../types.js';

const win = (over: Partial<WindowInstance> & { windowId: string }): WindowInstance => ({
	progName: over.progName ?? `${over.windowId}.exe`,
	title: over.title ?? over.windowId,
	zIndex: over.zIndex ?? 1,
	minimized: false,
	maximized: false,
	metadata: {},
	...over,
});

const build = (...windows: WindowInstance[]): WindowManagerState => {
	let state = initialWindowManagerState;
	for (const w of windows) state = windowReducer(state, addWindow(w));
	return state;
};

describe('frontWindow / isFrontWindow', () => {
	it('returns the highest-z visible window', () => {
		const state = build(win({ windowId: 'a', zIndex: 1 }), win({ windowId: 'b', zIndex: 2 }));
		expect(frontWindow(state)?.windowId).toBe('b');
		expect(isFrontWindow(state, 'b')).toBe(true);
		expect(isFrontWindow(state, 'a')).toBe(false);
	});

	it('ignores minimised windows', () => {
		let state = build(win({ windowId: 'a', zIndex: 1 }), win({ windowId: 'b', zIndex: 2 }));
		state = windowReducer(state, minimizeWindow('b'));
		expect(frontWindow(state)?.windowId).toBe('a');
	});

	it('returns null when nothing is visible', () => {
		expect(frontWindow(initialWindowManagerState)).toBeNull();
	});
});

describe('minimizedWindows / openWindowCount', () => {
	it('derives minimised set and count', () => {
		let state = build(win({ windowId: 'a' }), win({ windowId: 'b' }), win({ windowId: 'c' }));
		state = windowReducer(state, minimizeWindow('b'));
		expect(minimizedWindows(state).map((w) => w.windowId)).toEqual(['b']);
		expect(openWindowCount(state)).toBe(3);
	});
});

describe('getIndexedTitle', () => {
	const a = win({ windowId: 'aaa', progName: 'cosign.exe', title: 'Cosigner' });
	const b = win({ windowId: 'bbb', progName: 'cosign.exe', title: 'Cosigner' });
	const c = win({ windowId: 'ccc', progName: 'other.exe', title: 'Other' });

	it('returns the base title for a single instance', () => {
		expect(getIndexedTitle('Cosigner', 'cosign.exe', [a, c], 'aaa')).toBe('Cosigner');
	});

	it('numbers every instance once duplicates exist', () => {
		const windows = [a, b];
		expect(getIndexedTitle('Cosigner', 'cosign.exe', windows, 'aaa')).toBe('Cosigner¹');
		expect(getIndexedTitle('Cosigner', 'cosign.exe', windows, 'bbb')).toBe('Cosigner²');
	});

	it('returns the base title when inputs are missing', () => {
		expect(getIndexedTitle('X', undefined, [a, b], 'aaa')).toBe('X');
		expect(getIndexedTitle('X', 'cosign.exe', [], 'aaa')).toBe('X');
	});
});
