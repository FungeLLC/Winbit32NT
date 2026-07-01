import { describe, expect, it } from 'vitest';

import { completePhrase, generatePhrase, validatePhrase } from '../phrase.js';

// The canonical zero-entropy BIP-39 test vector (16 zero bytes).
const VALID_12 = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const ELEVEN_ABANDON = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon';

describe('validatePhrase', () => {
	it('accepts a valid mnemonic and reports its word count', () => {
		expect(validatePhrase(VALID_12)).toEqual({
			valid: true,
			wordCount: 12,
			lengthValid: true,
			invalidWords: [],
		});
	});

	it('is case-insensitive and whitespace-tolerant', () => {
		expect(validatePhrase(`  ABANDON   ${VALID_12.slice('abandon '.length).toUpperCase()}  `).valid).toBe(true);
	});

	it('flags a bad checksum without throwing', () => {
		const twelveAbandon = `${ELEVEN_ABANDON} abandon`;
		expect(validatePhrase(twelveAbandon)).toMatchObject({ valid: false, wordCount: 12, lengthValid: true, invalidWords: [] });
	});

	it('collects unknown words uniquely', () => {
		const result = validatePhrase('abandon notaword about notaword');
		expect(result.valid).toBe(false);
		expect(result.invalidWords).toEqual(['notaword']);
	});

	it('reports the expected lengths when the count is off', () => {
		const result = validatePhrase('abandon about legal winner wave');
		expect(result.lengthValid).toBe(false);
		expect(result.expectedLengths).toEqual([12, 15, 18, 21, 24]);
	});

	it('treats an empty phrase as invalid with no expectedLengths noise', () => {
		expect(validatePhrase('   ')).toEqual({ valid: false, wordCount: 0, lengthValid: false, invalidWords: [] });
	});
});

describe('completePhrase', () => {
	it('finds all 128 valid checksum words for 11 known words', () => {
		const { candidates, position } = completePhrase(ELEVEN_ABANDON);
		expect(position).toBe(12);
		expect(candidates).toContain('about');
		expect(candidates).toHaveLength(128);
		// Every candidate really does complete a valid phrase.
		for (const word of candidates) {
			expect(validatePhrase(`${ELEVEN_ABANDON} ${word}`).valid).toBe(true);
		}
	});

	it('throws on the wrong word count', () => {
		expect(() => completePhrase('abandon abandon')).toThrow(/11, 14, 17, 20, 23/);
	});

	it('throws on unknown words', () => {
		const eleven = ['notaword', ...Array(10).fill('abandon')].join(' ');
		expect(() => completePhrase(eleven)).toThrow(/Unknown word/);
	});
});

describe('generatePhrase', () => {
	it('generates a valid phrase of the default 12 words', () => {
		const { phrase, wordCount } = generatePhrase();
		expect(wordCount).toBe(12);
		expect(phrase.split(' ')).toHaveLength(12);
		expect(validatePhrase(phrase).valid).toBe(true);
	});

	it('honours other valid word counts', () => {
		for (const count of [15, 18, 21, 24]) {
			const { phrase } = generatePhrase(count);
			expect(phrase.split(' ')).toHaveLength(count);
			expect(validatePhrase(phrase).valid).toBe(true);
		}
	});

	it('produces different phrases each call', () => {
		expect(generatePhrase().phrase).not.toBe(generatePhrase().phrase);
	});

	it('throws on an unsupported word count', () => {
		expect(() => generatePhrase(13)).toThrow(/12, 15, 18, 21, 24/);
	});
});
