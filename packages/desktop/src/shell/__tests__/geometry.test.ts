import { describe, expect, it } from 'vitest';

import { clamp, clampPosition, resizeBox, resizeByCorner, MIN_WINDOW_SIZE } from '../geometry.js';

describe('clamp', () => {
	it('bounds a value to the range', () => {
		expect(clamp(5, 0, 10)).toBe(5);
		expect(clamp(-3, 0, 10)).toBe(0);
		expect(clamp(99, 0, 10)).toBe(10);
	});
});

describe('clampPosition', () => {
	const size = { width: 100, height: 80 };
	const bounds = { width: 800, height: 600 };

	it('keeps a window inside the bounds', () => {
		expect(clampPosition({ x: 50, y: 40 }, size, bounds)).toEqual({ x: 50, y: 40 });
		expect(clampPosition({ x: -20, y: -10 }, size, bounds)).toEqual({ x: 0, y: 0 });
		expect(clampPosition({ x: 9999, y: 9999 }, size, bounds)).toEqual({ x: 700, y: 520 });
	});

	it('pins to top-left when the window is larger than the bounds', () => {
		expect(clampPosition({ x: 5, y: 5 }, { width: 900, height: 700 }, bounds)).toEqual({ x: 0, y: 0 });
	});
});

describe('resizeBox', () => {
	it('applies a delta', () => {
		expect(resizeBox({ width: 300, height: 200 }, 50, -30)).toEqual({ width: 350, height: 170 });
	});

	it('honours the minimum size', () => {
		expect(resizeBox({ width: 220, height: 130 }, -100, -100)).toEqual(MIN_WINDOW_SIZE);
	});

	it('honours an optional maximum', () => {
		const max = { width: 400, height: 300 };
		expect(resizeBox({ width: 380, height: 290 }, 100, 100, MIN_WINDOW_SIZE, max)).toEqual(max);
	});
});

describe('resizeByCorner', () => {
	const origin = { x: 100, y: 100, width: 300, height: 200 };

	it('SE grows width/height, top-left fixed', () => {
		expect(resizeByCorner('se', origin, 50, 40)).toEqual({ x: 100, y: 100, width: 350, height: 240 });
	});

	it('NW moves the top-left, far corner fixed', () => {
		expect(resizeByCorner('nw', origin, 20, 30)).toEqual({ x: 120, y: 130, width: 280, height: 170 });
	});

	it('NE moves the top, grows width', () => {
		expect(resizeByCorner('ne', origin, 50, 30)).toEqual({ x: 100, y: 130, width: 350, height: 170 });
	});

	it('SW moves the left, grows height', () => {
		expect(resizeByCorner('sw', origin, 20, 40)).toEqual({ x: 120, y: 100, width: 280, height: 240 });
	});

	it('honours the minimum on the moving edge without crossing the far edge', () => {
		// Dragging NW far past the far corner clamps to min and keeps the far edge.
		const r = resizeByCorner('nw', origin, 9999, 9999, { width: 200, height: 120 });
		expect(r).toEqual({ x: 200, y: 180, width: 200, height: 120 });
	});

	it('clamps growth to the desktop edge when bounds are given', () => {
		const bounds = { width: 500, height: 400 };
		expect(resizeByCorner('se', origin, 9999, 9999, MIN_WINDOW_SIZE, bounds)).toEqual({
			x: 100,
			y: 100,
			width: 400,
			height: 300,
		});
	});
});
