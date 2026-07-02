/**
 * @fileoverview The app-manifest surface: the typed `Program`/`Manifest`
 * types and the helpers that bind a manifest's commands to the command bus.
 */

export type { Program, Manifest } from './types.js';

export {
	findProgram,
	flattenPrograms,
	programCommands,
	collectCommands,
	programHashSlug,
	registerManifestCommands,
	type RegisterManifestResult,
} from './registry.js';
