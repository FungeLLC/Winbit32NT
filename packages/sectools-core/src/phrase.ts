/**
 * @fileoverview BIP-39 seed-phrase hygiene — validate, complete (find checksum
 * words) and generate. A faithful port of the live winbit32MCP utility tools
 * (`payments-gateway/src/utility-tools.js`), using the same `@scure/bip39`
 * primitives so results match the deployed server.
 *
 * Everything is local and offline: inputs are processed in memory and returned;
 * nothing is stored, logged or sent anywhere. These functions handle SECRET
 * MATERIAL IN FLIGHT — callers who care should run them locally.
 */

import { generateMnemonic, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';

/** Full mnemonic word counts BIP-39 permits. */
export const VALID_PHRASE_LENGTHS = [12, 15, 18, 21, 24] as const;

/** Word counts one short of a valid phrase — a checksum word can complete them. */
export const COMPLETABLE_LENGTHS = [11, 14, 17, 20, 23] as const;

/** Entropy strength (bits) for each valid word count. */
const STRENGTH_BY_LENGTH: Record<number, number> = {
	12: 128,
	15: 160,
	18: 192,
	21: 224,
	24: 256,
};

/** Split a phrase into normalised (trimmed, lower-cased) words. */
const normaliseWords = (phrase: string): string[] =>
	String(phrase ?? '')
		.trim()
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean);

/** The result of {@link validatePhrase}. */
export interface PhraseValidation {
	valid: boolean;
	wordCount: number;
	lengthValid: boolean;
	invalidWords: string[];
	/** Present only when the length is off, to guide the caller. */
	expectedLengths?: number[];
}

/**
 * Validate a BIP-39 mnemonic: word membership, length and checksum. Never
 * throws — agents need the diagnosis, not an exception.
 */
export const validatePhrase = (phrase: string): PhraseValidation => {
	const words = normaliseWords(phrase);
	const invalidWords = [...new Set(words.filter((word) => !wordlist.includes(word)))];
	const lengthValid = (VALID_PHRASE_LENGTHS as readonly number[]).includes(words.length);
	const valid = lengthValid && invalidWords.length === 0 ? validateMnemonic(words.join(' '), wordlist) : false;
	return {
		valid,
		wordCount: words.length,
		lengthValid,
		invalidWords,
		...(lengthValid || words.length === 0 ? {} : { expectedLengths: [...VALID_PHRASE_LENGTHS] }),
	};
};

/** The result of {@link completePhrase}. */
export interface PhraseCompletion {
	/** Every wordlist entry that yields a valid checksum in the final position. */
	candidates: string[];
	/** 1-based index of the completed (final) word. */
	position: number;
}

/**
 * Given 11/14/17/20/23 known words, return every valid final checksum word.
 * Throws when the partial phrase is the wrong length or contains unknown words.
 */
export const completePhrase = (partialPhrase: string): PhraseCompletion => {
	const words = normaliseWords(partialPhrase);
	if (!(COMPLETABLE_LENGTHS as readonly number[]).includes(words.length)) {
		throw new Error(`partialPhrase must have ${COMPLETABLE_LENGTHS.join(', ')} words (got ${words.length})`);
	}
	const unknown = [...new Set(words.filter((word) => !wordlist.includes(word)))];
	if (unknown.length > 0) {
		throw new Error(`Unknown word(s): ${unknown.join(', ')}`);
	}
	const candidates = wordlist.filter((word) => validateMnemonic([...words, word].join(' '), wordlist));
	return { candidates, position: words.length + 1 };
};

/** The result of {@link generatePhrase}. */
export interface GeneratedPhrase {
	phrase: string;
	wordCount: number;
}

/**
 * Generate a fresh BIP-39 mnemonic of `wordCount` words (default 12) via the
 * runtime CSPRNG. The returned phrase is sensitive.
 */
export const generatePhrase = (wordCount: number = 12): GeneratedPhrase => {
	const strength = STRENGTH_BY_LENGTH[wordCount];
	if (!strength) {
		throw new Error(`wordCount must be one of ${VALID_PHRASE_LENGTHS.join(', ')}`);
	}
	const phrase = generateMnemonic(wordlist, strength);
	return { phrase, wordCount };
};
