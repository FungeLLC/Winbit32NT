import { describe, expect, it } from 'vitest';

import { deepMerge, isPlainObject } from '../deepMerge.js';

describe('isPlainObject', () => {
	it('accepts object literals and null-prototype objects', () => {
		expect(isPlainObject({})).toBe(true);
		expect(isPlainObject(Object.create(null))).toBe(true);
	});

	it('rejects arrays, null, primitives and class instances', () => {
		expect(isPlainObject([])).toBe(false);
		expect(isPlainObject(null)).toBe(false);
		expect(isPlainObject(5)).toBe(false);
		expect(isPlainObject(new Date())).toBe(false);
	});
});

describe('deepMerge', () => {
	it('merges nested plain objects recursively', () => {
		const out = deepMerge({ a: { x: 1, y: 2 } }, { a: { y: 3, z: 4 } });
		expect(out).toEqual({ a: { x: 1, y: 3, z: 4 } });
	});

	it('replaces arrays and primitives rather than merging', () => {
		expect(deepMerge({ list: [1, 2] }, { list: [3] })).toEqual({ list: [3] });
		expect(deepMerge({ n: 1 }, { n: 2 })).toEqual({ n: 2 });
	});

	it('does not mutate its inputs', () => {
		const target = { a: { x: 1 } };
		const source = { a: { y: 2 } };
		deepMerge(target, source);
		expect(target).toEqual({ a: { x: 1 } });
		expect(source).toEqual({ a: { y: 2 } });
	});

	it('applies sources left to right and skips undefined', () => {
		expect(deepMerge({ a: 1 }, undefined, { a: 2 }, { b: 3 })).toEqual({ a: 2, b: 3 });
	});
});
