/**
 * @fileoverview Pure window-geometry helpers for drag and resize. Kept
 * separate from the React wiring so the maths is unit-testable (pointer
 * events in jsdom are unreliable).
 */

/** A width/height pair, in CSS pixels. */
export interface Size {
	width: number;
	height: number;
}

/** A top-left position, in CSS pixels. */
export interface Position {
	x: number;
	y: number;
}

/** Smallest a window may be resized to. */
export const MIN_WINDOW_SIZE: Size = { width: 200, height: 120 };

/** Clamp `n` into the inclusive range `[min, max]`. */
export const clamp = (n: number, min: number, max: number): number =>
	Math.min(Math.max(n, min), max);

/**
 * Keep a window of `size` within `bounds`: `x`/`y` stay `>= 0` and the window
 * never spills past the right/bottom edge. When the window is larger than the
 * bounds, it pins to the top-left.
 */
export const clampPosition = (pos: Position, size: Size, bounds: Size): Position => ({
	x: clamp(pos.x, 0, Math.max(0, bounds.width - size.width)),
	y: clamp(pos.y, 0, Math.max(0, bounds.height - size.height)),
});

/**
 * Apply a resize delta to `size`, honouring a minimum and an optional maximum
 * (e.g. the remaining room to the desktop edge).
 */
export const resizeBox = (
	size: Size,
	dx: number,
	dy: number,
	min: Size = MIN_WINDOW_SIZE,
	max?: Size,
): Size => ({
	width: clamp(size.width + dx, min.width, max ? max.width : Number.POSITIVE_INFINITY),
	height: clamp(size.height + dy, min.height, max ? max.height : Number.POSITIVE_INFINITY),
});
