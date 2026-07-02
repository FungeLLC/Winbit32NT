/**
 * @fileoverview The Phrase Hunter core — recover a BIP-39 phrase that is
 * missing ONE word somewhere. A port of the original WINBIT32 Hunter's
 * missing-word search (its only working mode), as a pure function: try every
 * wordlist word at the requested position — or at EVERY position — and
 * return each insertion that yields a checksum-valid phrase.
 *
 * This generalises {@link "./phrase".completePhrase}, which only tries the
 * final position. (The original UI never tried insertion *after* the last
 * word — a quirk, not a feature — so hunting `any` here covers positions
 * 1..n+1 and strictly supersedes it.)
 *
 * Local and offline, like everything in sectools-core: inputs are processed
 * in memory and returned; nothing is stored, logged or sent anywhere. The
 * outputs are SENSITIVE — they are candidate seed phrases.
 */

import { wordlist } from '@scure/bip39/wordlists/english.js';

import { COMPLETABLE_LENGTHS, isChecksumValidWords, normaliseWords } from './phrase.js';

/** `position` value meaning "try every insertion point". */
export const ANY_POSITION = 'any';

/** One checksum-valid recovery: `word` inserted at 1-based `position`. */
export interface HuntCandidate {
	phrase: string;
	position: number;
	word: string;
}

/** The result of {@link huntMissingWord}. */
export interface MissingWordHunt {
	/** Every valid recovery, deduplicated by phrase (first position wins). */
	candidates: HuntCandidate[];
	/** Insertions attempted (positions × wordlist size). */
	tried: number;
	/** The 1-based insertion points searched. */
	positions: number[];
}

/**
 * Hunt for a missing word: insert every wordlist word at `position`
 * (1-based; `'any'`/undefined = every position 1..n+1) and collect the
 * insertions that validate. Throws when the input is not one word short of
 * a valid phrase (11/14/17/20/23 words), contains unknown words, or the
 * position is out of range.
 *
 * Synchronous by design — the worst case (23 words, `any`: 24 × 2048
 * checksum checks) stays well under a second, so callers need no batching.
 */
export const huntMissingWord = (
	partialPhrase: string,
	position: number | typeof ANY_POSITION = ANY_POSITION,
): MissingWordHunt => {
	const words = normaliseWords(partialPhrase);
	if (!(COMPLETABLE_LENGTHS as readonly number[]).includes(words.length)) {
		throw new Error(
			`partialPhrase must have ${COMPLETABLE_LENGTHS.join(', ')} words (got ${words.length})`,
		);
	}
	const unknown = [...new Set(words.filter((word) => !wordlist.includes(word)))];
	if (unknown.length > 0) {
		throw new Error(`Unknown word(s): ${unknown.join(', ')}`);
	}

	const lastPosition = words.length + 1;
	let positions: number[];
	if (position === ANY_POSITION) {
		positions = Array.from({ length: lastPosition }, (_, index) => index + 1);
	} else {
		if (!Number.isInteger(position) || position < 1 || position > lastPosition) {
			throw new Error(`position must be 1..${lastPosition} (got ${position})`);
		}
		positions = [position];
	}

	const seen = new Set<string>();
	const candidates: HuntCandidate[] = [];
	for (const insertAt of positions) {
		const attempt = [...words];
		attempt.splice(insertAt - 1, 0, ''); // slot we overwrite per candidate word
		for (const word of wordlist) {
			attempt[insertAt - 1] = word;
			if (!isChecksumValidWords(attempt)) continue;
			const phrase = attempt.join(' ');
			if (seen.has(phrase)) continue;
			seen.add(phrase);
			candidates.push({ phrase, position: insertAt, word });
		}
	}

	return { candidates, tried: positions.length * wordlist.length, positions };
};
