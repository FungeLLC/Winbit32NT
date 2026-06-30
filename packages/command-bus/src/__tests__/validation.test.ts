import { describe, expect, it } from 'vitest';

import { assertCommandInput, paramsToJsonSchema, typeOk } from '../validation.js';
import type { CommandParams } from '../types.js';

describe('typeOk', () => {
	it('matches each primitive type', () => {
		expect(typeOk('x', 'string')).toBe(true);
		expect(typeOk(true, 'boolean')).toBe(true);
		expect(typeOk(1.5, 'number')).toBe(true);
		expect(typeOk(3, 'integer')).toBe(true);
	});

	it('rejects mismatches and non-finite/non-integer numbers', () => {
		expect(typeOk(1, 'string')).toBe(false);
		expect(typeOk('1', 'number')).toBe(false);
		expect(typeOk(Number.NaN, 'number')).toBe(false);
		expect(typeOk(Number.POSITIVE_INFINITY, 'number')).toBe(false);
		expect(typeOk(3.5, 'integer')).toBe(false);
	});
});

describe('assertCommandInput', () => {
	const params: CommandParams = {
		ufvk: { type: 'string', description: 'viewing key', required: true },
		height: { type: 'integer', description: 'block height', minimum: 0, maximum: 100 },
		action: { type: 'string', description: 'side', enum: ['shield', 'deshield'] },
		note: { type: 'string', description: 'optional note' },
	};

	it('passes a valid input', () => {
		expect(() =>
			assertCommandInput('t', { ufvk: 'uview1', height: 10, action: 'shield' }, params),
		).not.toThrow();
	});

	it('treats null/undefined as absent (only required ones throw)', () => {
		expect(() => assertCommandInput('t', { ufvk: 'uview1', note: null }, params)).not.toThrow();
		expect(() => assertCommandInput('t', { height: 5 }, params)).toThrow(/missing required param 'ufvk'/);
	});

	it('enforces types', () => {
		expect(() => assertCommandInput('t', { ufvk: 123 }, params)).toThrow(/must be a string/);
		expect(() => assertCommandInput('t', { ufvk: 'u', height: 1.5 }, params)).toThrow(/must be a integer/);
	});

	it('enforces enum membership', () => {
		expect(() => assertCommandInput('t', { ufvk: 'u', action: 'burn' }, params)).toThrow(
			/must be one of shield, deshield/,
		);
	});

	it('enforces inclusive bounds', () => {
		expect(() => assertCommandInput('t', { ufvk: 'u', height: -1 }, params)).toThrow(/>= 0/);
		expect(() => assertCommandInput('t', { ufvk: 'u', height: 101 }, params)).toThrow(/<= 100/);
		expect(() => assertCommandInput('t', { ufvk: 'u', height: 0 }, params)).not.toThrow();
		expect(() => assertCommandInput('t', { ufvk: 'u', height: 100 }, params)).not.toThrow();
	});
});

describe('paramsToJsonSchema', () => {
	it('produces an object schema with properties, required and bounds', () => {
		const schema = paramsToJsonSchema({
			ufvk: { type: 'string', description: 'viewing key', required: true },
			height: { type: 'integer', description: 'height', minimum: 0, default: 0 },
			action: { type: 'string', description: 'side', enum: ['shield', 'deshield'] },
		});

		expect(schema).toEqual({
			type: 'object',
			additionalProperties: false,
			required: ['ufvk'],
			properties: {
				ufvk: { type: 'string', description: 'viewing key' },
				height: { type: 'integer', description: 'height', minimum: 0, default: 0 },
				action: { type: 'string', description: 'side', enum: ['shield', 'deshield'] },
			},
		});
	});

	it('omits the required array when nothing is required', () => {
		const schema = paramsToJsonSchema({ x: { type: 'number', description: 'x' } });
		expect(schema.required).toBeUndefined();
	});

	it('copies enum arrays (no shared reference with the spec)', () => {
		const sourceEnum = ['a', 'b'] as const;
		const schema = paramsToJsonSchema({ k: { type: 'string', description: 'k', enum: sourceEnum } });
		expect(schema.properties.k?.enum).toEqual(['a', 'b']);
		expect(schema.properties.k?.enum).not.toBe(sourceEnum);
	});
});
