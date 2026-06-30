/**
 * @fileoverview Minimal deep merge for window content — replaces the original
 * `lodash/merge` so the desktop's state layer stays dependency-free.
 *
 * Plain objects are merged recursively; everything else (arrays, primitives,
 * class instances, functions) is replaced. Sources are applied left to right.
 * Inputs are never mutated.
 */

type PlainObject = Record<string, unknown>;

/** True for `{...}` literals / null-prototype objects, not arrays/instances. */
export const isPlainObject = (value: unknown): value is PlainObject => {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const proto = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
};

/** Deep-merge plain objects (recursively); other values are replaced. */
export const deepMerge = <T extends PlainObject>(
	target: T,
	...sources: Array<PlainObject | undefined>
): T => {
	const out: PlainObject = { ...target };
	for (const source of sources) {
		if (!source) continue;
		for (const [key, value] of Object.entries(source)) {
			const existing = out[key];
			out[key] =
				isPlainObject(existing) && isPlainObject(value)
					? deepMerge(existing, value)
					: value;
		}
	}
	return out as T;
};
