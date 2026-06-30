import { describe, expect, it } from 'vitest';

import { createWindow } from '../windowFactory.js';
import type { ProgramNode } from '../types.js';

const program: ProgramNode = {
	progName: 'cosign.exe',
	title: 'Cosigner',
	icon: '🤝',
	initialPosition: { x: 'auto', y: 0, width: 400, height: 520 },
};

describe('createWindow', () => {
	it('produces a window with a fresh id and the next z-index', () => {
		let counter = 0;
		const { window, nextZIndex } = createWindow(program, {
			highestZIndex: 4,
			generateId: () => `id-${++counter}`,
		});
		expect(window.windowId).toBe('id-1');
		expect(window.zIndex).toBe(5);
		expect(nextZIndex).toBe(5);
		expect(window.progName).toBe('cosign.exe');
		expect(window.title).toBe('Cosigner');
	});

	it('defaults z-index base to 1 and metadata to {}', () => {
		const { window, nextZIndex } = createWindow(program, { generateId: () => 'x' });
		expect(nextZIndex).toBe(2);
		expect(window.zIndex).toBe(2);
		expect(window.metadata).toEqual({});
	});

	it('carries metadata through', () => {
		const { window } = createWindow(program, { generateId: () => 'x', metadata: { parentWindowId: 'p1' } });
		expect(window.metadata).toEqual({ parentWindowId: 'p1' });
	});

	it('honours program minimized/maximized defaults', () => {
		const { window } = createWindow({ ...program, maximized: true }, { generateId: () => 'x' });
		expect(window.maximized).toBe(true);
		expect(window.minimized).toBe(false);
	});

	it('does not mutate the source program', () => {
		const snapshot = JSON.stringify(program);
		createWindow(program, { generateId: () => 'x', metadata: { a: 1 } });
		expect(JSON.stringify(program)).toBe(snapshot);
	});

	it('generates unique ids by default across calls', () => {
		const a = createWindow(program).window.windowId;
		const b = createWindow(program).window.windowId;
		expect(a).not.toBe(b);
		expect(a.length).toBeGreaterThan(0);
	});
});
