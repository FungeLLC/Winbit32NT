import { describe, expect, it } from 'vitest';

import { bytesToHex, hexToBytes, isHex, stripHexPrefix } from '../hex.js';

describe('isHex', () => {
	it('accepts non-empty, even-length hex (with or without 0x)', () => {
		expect(isHex('deadbeef')).toBe(true);
		expect(isHex('0xDEADBEEF')).toBe(true);
		expect(isHex('00')).toBe(true);
	});

	it('rejects empty, odd-length or non-hex input', () => {
		expect(isHex('')).toBe(false);
		expect(isHex('abc')).toBe(false);
		expect(isHex('zz')).toBe(false);
		expect(isHex('0x')).toBe(false);
	});
});

describe('hexToBytes / bytesToHex', () => {
	it('round-trips and strips the 0x prefix', () => {
		expect(bytesToHex(hexToBytes('deadbeef'))).toBe('deadbeef');
		expect(bytesToHex(hexToBytes('0xDeAdBeEf'))).toBe('deadbeef');
		expect([...hexToBytes('00ff')]).toEqual([0, 255]);
	});

	it('throws on malformed hex', () => {
		expect(() => hexToBytes('xyz')).toThrow();
		expect(() => hexToBytes('abc')).toThrow();
	});
});

describe('stripHexPrefix', () => {
	it('removes only a leading 0x/0X', () => {
		expect(stripHexPrefix('0xff')).toBe('ff');
		expect(stripHexPrefix('0Xff')).toBe('ff');
		expect(stripHexPrefix('ff')).toBe('ff');
	});
});
