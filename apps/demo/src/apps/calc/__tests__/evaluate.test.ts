import { describe, expect, it } from 'vitest';

import { CalcError, evaluate } from '../evaluate.js';

describe('evaluate', () => {
	it('does basic arithmetic', () => {
		expect(evaluate('2 + 3')).toBe(5);
		expect(evaluate('10 - 4')).toBe(6);
		expect(evaluate('6 * 7')).toBe(42);
		expect(evaluate('20 / 5')).toBe(4);
	});

	it('honours operator precedence', () => {
		expect(evaluate('2 + 3 * 4')).toBe(14);
		expect(evaluate('2 * 3 + 4')).toBe(10);
		expect(evaluate('10 - 2 * 3')).toBe(4);
	});

	it('is left-associative for same precedence', () => {
		expect(evaluate('10 / 2 / 5')).toBe(1);
		expect(evaluate('8 - 3 - 2')).toBe(3);
	});

	it('respects parentheses', () => {
		expect(evaluate('2 * (3 + 4)')).toBe(14);
		expect(evaluate('(1 + 2) * (3 + 4)')).toBe(21);
		expect(evaluate('((2))')).toBe(2);
	});

	it('handles unary minus and plus', () => {
		expect(evaluate('-5')).toBe(-5);
		expect(evaluate('-5 + 3')).toBe(-2);
		expect(evaluate('2 * -3')).toBe(-6);
		expect(evaluate('-(3 + 2)')).toBe(-5);
		expect(evaluate('+7')).toBe(7);
	});

	it('handles decimals', () => {
		expect(evaluate('0.1 + 0.2')).toBeCloseTo(0.3, 10);
		expect(evaluate('.5 * 4')).toBe(2);
	});

	it('accepts the unicode operator glyphs', () => {
		expect(evaluate('6 × 7')).toBe(42);
		expect(evaluate('20 ÷ 4')).toBe(5);
		expect(evaluate('−5 + 1')).toBe(-4);
	});

	it('throws on division by zero', () => {
		expect(() => evaluate('1 / 0')).toThrow(CalcError);
		expect(() => evaluate('1 / 0')).toThrow(/divide by zero/i);
	});

	it('throws on malformed input', () => {
		expect(() => evaluate('')).toThrow(CalcError);
		expect(() => evaluate('   ')).toThrow(/empty/i);
		expect(() => evaluate('2 +')).toThrow(CalcError);
		expect(() => evaluate('2 3')).toThrow(CalcError);
		expect(() => evaluate('(1 + 2')).toThrow(/parentheses/i);
		expect(() => evaluate('1 + 2)')).toThrow(/parentheses/i);
		expect(() => evaluate('2 ** 3')).toThrow(CalcError);
		expect(() => evaluate('abc')).toThrow(/Unexpected character/i);
		expect(() => evaluate('1.2.3 + 1')).toThrow(/Bad number/i);
	});
});
