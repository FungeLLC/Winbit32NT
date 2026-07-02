/**
 * @fileoverview Walk an app manifest: find/flatten programs and register
 * every window's declared commands onto a command bus.
 *
 * `registerManifestCommands` is the concrete "PowerShell moment" wiring —
 * after it runs, each window's actions are live commands the desktop UI and
 * an MCP agent both call, and the AI titlebar button can enumerate a window's
 * tools via `registry.list({ app })`.
 */

import type { CommandDescriptor, CommandRegistry } from '@winbit32/command-bus';
import type { Manifest, Program } from './types.js';

/** Normalise a launcher name to its `.exe` form for matching. */
const withExe = (progName: string): string =>
	progName.toLowerCase().endsWith('.exe') ? progName.toLowerCase() : `${progName.toLowerCase()}.exe`;

/**
 * The URL-hash slug for a program: its `progName` without the `.exe` suffix.
 * We deliberately keep `.exe` out of the address bar (it reads as "dodgy
 * download" to visitors); `findProgram` matches either form, so the slug
 * round-trips back to the program on deep-link. e.g. `phunter.exe` → `phunter`.
 */
export const programHashSlug = (progName: string): string => progName.replace(/\.exe$/i, '');

/**
 * Depth-first search for a program by `progName` (with or without the `.exe`
 * suffix). Skips `openLevel` stubs (which re-open in a parent manager rather
 * than render). Ported from `WindowManagerFunctions.recursiveFindProgram`.
 */
export const findProgram = (programs: Manifest, progName: string): Program | undefined => {
	const target = withExe(progName);
	for (const program of programs) {
		const name = withExe(program.progName);
		if (name === target && program.openLevel === undefined) return program;
		if (program.programs) {
			const nested = findProgram(program.programs, progName);
			if (nested) return nested;
		}
	}
	return undefined;
};

/** Flatten the manifest tree into a depth-first list of programs. */
export const flattenPrograms = (programs: Manifest): Program[] => {
	const out: Program[] = [];
	const walk = (list: Manifest): void => {
		for (const program of list) {
			out.push(program);
			if (program.programs) walk(program.programs);
		}
	};
	walk(programs);
	return out;
};

/** The commands a specific window declares (empty if none / not found). */
export const programCommands = (programs: Manifest, progName: string): CommandDescriptor[] => {
	const program = findProgram(programs, progName);
	return program?.commands ? [...program.commands] : [];
};

/**
 * Every command in the manifest, each with its `app` defaulted to the owning
 * window's `progName` (without mutating the source descriptor). The same
 * command object is never collected twice even if a program node appears in
 * the tree more than once (matched by reference).
 */
export const collectCommands = (programs: Manifest): CommandDescriptor[] => {
	const out: CommandDescriptor[] = [];
	const seen = new Set<CommandDescriptor>();
	for (const program of flattenPrograms(programs)) {
		if (!program.commands) continue;
		for (const command of program.commands) {
			if (seen.has(command)) continue;
			seen.add(command);
			out.push(command.app === undefined ? { ...command, app: program.progName } : command);
		}
	}
	return out;
};

/** Result of {@link registerManifestCommands}. */
export interface RegisterManifestResult {
	count: number;
	names: string[];
}

/**
 * Register every command declared in `programs` onto `registry`. Each
 * command's `app` defaults to its window's `progName`. Throws (via the
 * registry) on a duplicate command name — manifests must be globally unique.
 */
export const registerManifestCommands = (
	registry: CommandRegistry,
	programs: Manifest,
): RegisterManifestResult => {
	const commands = collectCommands(programs);
	registry.registerAll(commands);
	return { count: commands.length, names: commands.map((c) => c.name) };
};
