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

/** A window's position + size — as the resize maths works on. */
export interface Box extends Position, Size {}

/** Which corner grip is being dragged. */
export type Corner = 'se' | 'sw' | 'ne' | 'nw';

/**
 * Resize from any corner. East/south corners grow width/height (clamped to the
 * desktop edge when `bounds` is given); west/north corners move the opposite
 * edge, so the top-left shifts while the far edge stays put — and never past
 * `0`. The result honours `min` on both axes.
 */
export const resizeByCorner = (
	corner: Corner,
	origin: Box,
	dx: number,
	dy: number,
	min: Size = MIN_WINDOW_SIZE,
	bounds?: Size,
): Box => {
	const right = origin.x + origin.width;
	const bottom = origin.y + origin.height;
	let { x, y, width, height } = origin;

	if (corner === 'se' || corner === 'ne') {
		width = clamp(origin.width + dx, min.width, bounds ? bounds.width - origin.x : Number.POSITIVE_INFINITY);
	} else {
		width = clamp(origin.width - dx, min.width, right);
		x = right - width;
	}

	if (corner === 'se' || corner === 'sw') {
		height = clamp(origin.height + dy, min.height, bounds ? bounds.height - origin.y : Number.POSITIVE_INFINITY);
	} else {
		height = clamp(origin.height - dy, min.height, bottom);
		y = bottom - height;
	}

	return { x, y, width, height };
};
