/**
 * @fileoverview The demo desktop. Builds the manifest, registers its commands
 * on a single command bus, and renders the WindowManager. There are no desktop
 * icons: Program Manager opens by default (the shell) and launches every app.
 * The windows drag, resize, minimise, maximise and tile, and every app button
 * runs a bus command — the same surface an MCP agent would drive.
 */

import { useMemo } from 'react';
import { createCommandRegistry } from '@winbit32/command-bus';
import {
	DesktopStateProvider,
	WindowManager,
	programHashSlug,
	registerManifestCommands,
} from '@winbit32/desktop';

import { createManifest } from './manifest.js';

/** Where the headless NT-MCP entry is documented (linked from the AI panel). */
const MCP_SETUP_URL = 'https://github.com/FungeLLC/Winbit32NT/tree/main/apps/mcp';

/** A ready-to-paste `mcp.json` example for the stdio NT-MCP server. */
const MCP_EXAMPLE = `{
	"mcpServers": {
		"winbit32-nt": {
			"command": "node",
			"args": ["/path/to/Winbit32NT/apps/mcp/dist/main.js"]
		}
	}
}`;

export const App = () => {
	const { manifest, bus } = useMemo(() => {
		const built = createManifest();
		const registry = createCommandRegistry();
		registerManifestCommands(registry, built);
		return { manifest: built, bus: registry };
	}, []);

	return (
		<DesktopStateProvider>
			<WindowManager
				programs={manifest}
				registry={bus}
				onHashChange={(progName) => {
					// Keep `.exe` out of the address bar — deep-links use the clean slug.
					window.location.hash = programHashSlug(progName);
				}}
				onHelp={() => window.open('https://github.com/FungeLLC/Winbit32NT#readme', '_blank', 'noopener')}
				agentSetup={{
					href: MCP_SETUP_URL,
					linkLabel: 'How to connect an agent (MCP setup)',
					example: MCP_EXAMPLE,
				}}
			/>
		</DesktopStateProvider>
	);
};
