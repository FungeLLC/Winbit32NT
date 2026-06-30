/**
 * @fileoverview Pure window factory — turns a {@link ProgramNode} into a live
 * {@link WindowInstance} with a fresh id and the next z-index.
 *
 * The original `createNewWindow` mixed this with DOM side-effects (wait
 * cursor, URL hash) and app coupling (vault-scope registration). Those move
 * to the React shell / app lifecycle hooks; this stays pure and testable.
 */

import type { ProgramNode, WindowInstance } from './types.js';

/** Options for {@link createWindow}. */
export interface CreateWindowOptions {
	/** Metadata forwarded to the window (URL-hash payload, parent id, …). */
	metadata?: Record<string, unknown>;
	/** The manager's current highest z-index (defaults to 1). */
	highestZIndex?: number;
	/** Injectable id generator (tests pass a deterministic one). */
	generateId?: () => string;
}

/** The product of {@link createWindow}. */
export interface CreateWindowResult {
	window: WindowInstance;
	/** The new highest z-index to store back on the manager. */
	nextZIndex: number;
}

/** Default id generator: `crypto.randomUUID` when available, else base-36. */
const defaultGenerateId = (): string => {
	const cryptoObj = (globalThis as { crypto?: Crypto }).crypto;
	if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
		return cryptoObj.randomUUID();
	}
	return Math.random().toString(36).slice(2, 12);
};

/**
 * Build a window instance for `program`. Pure: given the same id generator
 * and inputs, it produces the same window. Does not mutate `program`.
 */
export const createWindow = (
	program: ProgramNode,
	options: CreateWindowOptions = {},
): CreateWindowResult => {
	const highestZIndex = options.highestZIndex ?? 1;
	const generateId = options.generateId ?? defaultGenerateId;
	const windowId = generateId();
	const nextZIndex = highestZIndex + 1;

	const window: WindowInstance = {
		...program,
		windowId,
		zIndex: nextZIndex,
		minimized: program.minimized ?? false,
		maximized: program.maximized ?? false,
		metadata: options.metadata ?? {},
	};

	return { window, nextZIndex };
};
