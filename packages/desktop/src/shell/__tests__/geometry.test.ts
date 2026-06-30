import { describe, expect, it } from 'vitest';

import { clamp, clampPosition, resizeBox, MIN_WINDOW_SIZE } from '../geometry.js';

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
