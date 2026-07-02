import { describe, expect, it } from 'vitest';

import { huntMissingWord } from '../hunter.js';
import { completePhrase, validatePhrase } from '../phrase.js';

/** A valid 12-word phrase (the BIP-39 English test vector). */
const FULL_PHRASE = 'legal winner thank year wave sausage worth useful legal winner thank yellow';
const WORDS = FULL_PHRASE.split(' ');

/** FULL_PHRASE with the word at `index` (0-based) removed. */
const dropWord = (index: number): string => WORDS.filter((_, i) => i !== index).join(' ');

describe('huntMissingWord — finding the dropped word', () => {
	it('recovers a word dropped from the MIDDLE (position pinned)', () => {
		const hunt = huntMissingWord(dropWord(4), 5); // 'wave' lived at position 5
		expect(hunt.positions).toEqual([5]);
		expect(hunt.tried).toBe(2048);
		expect(hunt.candidates.map((c) => c.phrase)).toContain(FULL_PHRASE);
		const exact = hunt.candidates.find((c) => c.phrase === FULL_PHRASE)!;
		expect(exact).toMatchObject({ word: 'wave', position: 5 });
		// Every candidate really validates.
		for (const candidate of hunt.candidates) {
			expect(validatePhrase(candidate.phrase).valid).toBe(true);
		}
	});

	it('recovers a word dropped ANYWHERE when no position is given', () => {
		const hunt = huntMissingWord(dropWord(0)); // drop 'legal'
		expect(hunt.positions).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
		expect(hunt.tried).toBe(12 * 2048);
		expect(hunt.candidates.map((c) => c.phrase)).toContain(FULL_PHRASE);
	});

	it('deduplicates identical phrases from adjacent insertion points', () => {
		// Dropping one of the duplicated 'winner thank' pair: inserting the
		// word back before or after its twin makes the SAME phrase — it must
		// be reported once.
		const hunt = huntMissingWord(dropWord(1));
		const phrases = hunt.candidates.map((c) => c.phrase);
		expect(new Set(phrases).size).toBe(phrases.length);
		expect(phrases).toContain(FULL_PHRASE);
	});

	it('final position matches completePhrase (the hunt supersedes it)', () => {
		const partial = dropWord(11); // drop the last word
		const viaHunt = huntMissingWord(partial, 12).candidates.map((c) => c.word);
		const viaComplete = completePhrase(partial).candidates;
		expect(viaHunt).toEqual(viaComplete);
	});
});

describe('huntMissingWord — validation', () => {
	it('rejects a phrase not one-word-short', () => {
		expect(() => huntMissingWord(FULL_PHRASE)).toThrow(/11, 14, 17, 20, 23/);
		expect(() => huntMissingWord('abandon ability')).toThrow(/11, 14, 17, 20, 23/);
	});

	it('rejects unknown words', () => {
		expect(() => huntMissingWord(`${dropWord(0).replace('winner', 'winnner')}`)).toThrow(/Unknown word/);
	});

	it('rejects an out-of-range position', () => {
		expect(() => huntMissingWord(dropWord(0), 13)).toThrow(/position must be 1\.\.12/);
		expect(() => huntMissingWord(dropWord(0), 0)).toThrow(/position must be 1\.\.12/);
		expect(() => huntMissingWord(dropWord(0), 2.5)).toThrow(/position must be 1\.\.12/);
	});
});

describe('phrase_hunt_missing command wiring', () => {
	it('runs through the bus with and without a position', async () => {
		const { createCommandRegistry } = await import('@winbit32/command-bus');
		const { createPhraseHunterCommands } = await import('../commands.js');
		const bus = createCommandRegistry().registerAll(createPhraseHunterCommands());

		const pinned = await bus.execute('phrase_hunt_missing', { partialPhrase: dropWord(4), position: 5 });
		expect(pinned.ok).toBe(true);
		if (pinned.ok) {
			expect((pinned.value as { candidates: Array<{ phrase: string }> }).candidates.map((c) => c.phrase))
				.toContain(FULL_PHRASE);
		}

		const anywhere = await bus.execute('phrase_hunt_missing', { partialPhrase: dropWord(4) });
		expect(anywhere.ok).toBe(true);
		if (anywhere.ok) expect((anywhere.value as { tried: number }).tried).toBe(12 * 2048);

		const bad = await bus.execute('phrase_hunt_missing', { partialPhrase: dropWord(4), position: 99 });
		expect(bad.ok).toBe(false);
		if (!bad.ok) expect(bad.error.code).toBe('invalid_input');
	});
});
