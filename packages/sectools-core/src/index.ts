/**
 * @winbit32/sectools-core — local, keyless SecTools: BIP-39 phrase hygiene and
 * Shamir secret sharing, as pure functions plus ready-made command-bus
 * descriptors. Mirrors the live winbit32_* MCP utility tools; one handler
 * serves the desktop UI and an MCP agent alike.
 */

export { bytesToHex, hexToBytes, isHex, stripHexPrefix } from './hex.js';
export {
	completePhrase,
	generatePhrase,
	validatePhrase,
	COMPLETABLE_LENGTHS,
	VALID_PHRASE_LENGTHS,
	type GeneratedPhrase,
	type PhraseCompletion,
	type PhraseValidation,
} from './phrase.js';
export {
	huntMissingWord,
	ANY_POSITION,
	type HuntCandidate,
	type MissingWordHunt,
} from './hunter.js';
export {
	combineSecretShares,
	parseShares,
	splitSecretHex,
	MAX_SHARES,
	type ShamirCombine,
	type ShamirSplit,
} from './shamir.js';
export {
	createSecToolsCommands,
	createPhraseHunterCommands,
	SECTOOLS_APP,
	PHRASE_HUNTER_APP,
} from './commands.js';
