/**
 * @fileoverview The SecTools command descriptors — the reusable bridge that
 * turns the pure phrase/Shamir functions into command-bus commands. Register
 * them on any registry and they become BOTH desktop UI actions (via `run`) and
 * MCP tools (via `toToolDescriptors`) — one handler, two callers.
 *
 * Names mirror the live winbit32MCP utility tools (`phrase_validate`,
 * `phrase_complete`, `phrase_generate`, `shamir_split`, `shamir_combine`); a
 * host prefixes them (e.g. `winbit32_`). The one shape difference: the bus has
 * no array param in v1, so `shamir_combine` takes `sharesText` (a delimited
 * string) rather than the MCP `shares: string[]`.
 *
 * The Phrase Hunter (`phrase_hunt_missing`) is a separate command family —
 * a distinct window/app in the desktop, NT-first (not yet on the deployed
 * server) — so it has its own factory below rather than bloating the
 * deployed-parity SecTools set.
 */

import type { CommandDescriptor } from '@winbit32/command-bus';

import { ANY_POSITION, huntMissingWord } from './hunter.js';
import { completePhrase, generatePhrase, validatePhrase, VALID_PHRASE_LENGTHS } from './phrase.js';
import { combineSecretShares, MAX_SHARES, parseShares, splitSecretHex } from './shamir.js';

/** The app id every SecTools command groups under (the AI-button grouping). */
export const SECTOOLS_APP = 'sectools.exe';

/** The app id the Phrase Hunter command groups under. */
export const PHRASE_HUNTER_APP = 'phunter.exe';

const SUMMARY = 'Seed-phrase hygiene and Shamir secret sharing — entirely local and offline; nothing is stored or sent.';

const HUNTER_SUMMARY = 'Recover a BIP-39 phrase missing one word by checksum-searching every candidate — entirely local and offline.';

/**
 * Build the SecTools command descriptors. A factory (not an exported array)
 * so each registry gets its own instances and no shared mutable state.
 */
export const createSecToolsCommands = (): CommandDescriptor[] => [
	{
		name: 'phrase_validate',
		title: 'Validate a BIP-39 Seed Phrase',
		description: 'Check word membership, length and checksum of a BIP-39 mnemonic. Local; stores nothing. Never throws.',
		app: SECTOOLS_APP,
		custody: 'none',
		summary: SUMMARY,
		params: {
			phrase: { type: 'string', description: 'Space-separated mnemonic words', required: true },
		},
		example: { args: { phrase: 'legal winner thank year wave sausage worth useful legal winner thank yellow' }, does: 'reports valid: true' },
		handler: ({ phrase }) => validatePhrase(String(phrase ?? '')),
	},
	{
		name: 'phrase_complete',
		title: 'Find BIP-39 Checksum Words',
		description: `Given ${[11, 14, 17, 20, 23].join('/')} known words, list every valid final checksum word. Local.`,
		app: SECTOOLS_APP,
		custody: 'none',
		summary: SUMMARY,
		params: {
			partialPhrase: { type: 'string', description: 'A mnemonic one word short (11/14/17/20/23 words)', required: true },
		},
		example: { args: { partialPhrase: 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon' }, does: 'lists the valid 12th words' },
		handler: ({ partialPhrase }) => completePhrase(String(partialPhrase ?? '')),
	},
	{
		name: 'phrase_generate',
		title: 'Generate a BIP-39 Seed Phrase',
		description: 'Generate a fresh mnemonic via the runtime CSPRNG. The result is sensitive.',
		app: SECTOOLS_APP,
		custody: 'none',
		summary: SUMMARY,
		params: {
			wordCount: {
				type: 'integer',
				description: 'Word count',
				enum: [...VALID_PHRASE_LENGTHS],
				default: 12,
			},
		},
		example: { args: { wordCount: 12 }, does: 'returns a fresh 12-word phrase' },
		handler: ({ wordCount }) => generatePhrase(wordCount === undefined ? 12 : Number(wordCount)),
	},
	{
		name: 'shamir_split',
		title: 'Shamir-Split a Hex Secret',
		description: 'Split a hex secret into N shares; any K reconstruct it (GF(2^8)). Shares are returned hex-encoded. Local.',
		app: SECTOOLS_APP,
		custody: 'none',
		summary: SUMMARY,
		params: {
			secretHex: { type: 'string', description: 'The secret as even-length hex (optionally 0x-prefixed)', required: true },
			shares: { type: 'integer', description: 'Number of shares to produce', required: true, minimum: 2, maximum: MAX_SHARES },
			threshold: { type: 'integer', description: 'Shares required to reconstruct (2..shares)', required: true, minimum: 2, maximum: MAX_SHARES },
		},
		example: { args: { secretHex: 'deadbeef', shares: 5, threshold: 3 }, does: 'returns 5 shares, any 3 reconstruct' },
		handler: ({ secretHex, shares, threshold }) => splitSecretHex(String(secretHex ?? ''), Number(shares), Number(threshold)),
	},
	{
		name: 'shamir_combine',
		title: 'Reconstruct a Shamir-Split Secret',
		description: 'Reconstruct a hex secret from two or more shares (from shamir_split). Provide shares separated by spaces, commas or new lines. Local.',
		app: SECTOOLS_APP,
		custody: 'none',
		summary: SUMMARY,
		params: {
			sharesText: { type: 'string', description: 'Two or more hex shares, separated by spaces, commas or new lines', required: true },
		},
		example: { args: { sharesText: '<share1> <share2> <share3>' }, does: 'returns { secretHex }' },
		handler: ({ sharesText }) => combineSecretShares(parseShares(String(sharesText ?? ''))),
	},
];

/**
 * Build the Phrase Hunter command descriptor(s). A separate factory (and a
 * separate `app`) so the Hunter is its own window and its own agent tool,
 * kept out of the deployed-parity SecTools set.
 */
export const createPhraseHunterCommands = (): CommandDescriptor[] => [
	{
		name: 'phrase_hunt_missing',
		title: 'Hunt a Missing Phrase Word',
		description:
			'Recover a BIP-39 phrase missing ONE word: try every wordlist word at the given 1-based position (omit position to try every position) and return each insertion that passes the checksum. Local; results are sensitive.',
		app: PHRASE_HUNTER_APP,
		custody: 'none',
		summary: HUNTER_SUMMARY,
		params: {
			partialPhrase: {
				type: 'string',
				description: 'The phrase one word short (11/14/17/20/23 words)',
				required: true,
			},
			position: {
				type: 'integer',
				description: '1-based insertion point to try; omit to try all positions',
				minimum: 1,
				maximum: 24,
			},
		},
		example: {
			args: { partialPhrase: 'legal winner thank year wave sausage worth useful legal winner thank' },
			does: 'lists every word+position completing a valid phrase',
		},
		handler: ({ partialPhrase, position }) =>
			huntMissingWord(
				String(partialPhrase ?? ''),
				position === undefined || position === null ? ANY_POSITION : Number(position),
			),
	},
];
