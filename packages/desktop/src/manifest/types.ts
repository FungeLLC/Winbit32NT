/**
 * @fileoverview The app-manifest type — a `ProgramNode` that also declares
 * the agent-callable `commands` for its window. This is where the desktop
 * meets the command bus: a window's buttons/menus and an MCP agent run the
 * same handlers, declared right here in the manifest.
 */

import type { CommandDescriptor } from '@winbit32/command-bus';
import type { ProgramNode } from '../windowState/types.js';

/**
 * A program in an app manifest. Extends the window-model {@link ProgramNode}
 * with the command surface the window contributes and a tightened `programs`
 * type for nested launchers.
 */
export interface Program extends ProgramNode {
	/**
	 * Commands this window contributes to the bus. Their `app` defaults to
	 * this program's `progName` when registered (see `registerManifestCommands`).
	 */
	commands?: CommandDescriptor[];
	/** Nested launchers (a container's programs). */
	programs?: Program[];
}

/** A whole manifest is just the top-level program list. */
export type Manifest = Program[];
