/**
 * @fileoverview The demo desktop. Builds the manifest, registers its commands
 * on a single command bus, and renders the WindowManager. There are no desktop
 * icons: Program Manager opens by default (the shell) and launches every app.
 * The windows drag, resize, minimise, maximise and tile, and every app button
 * runs a bus command — the same surface an MCP agent would drive.
 */

import { useMemo } from 'react';
import { createCommandRegistry } from '@winbit32/command-bus';
import { DesktopStateProvider, WindowManager, registerManifestCommands } from '@winbit32/desktop';

import { createManifest } from './manifest.js';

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
					window.location.hash = progName;
				}}
				onHelp={() => window.open('https://github.com/FungeLLC/Winbit32NT#readme', '_blank', 'noopener')}
			/>
		</DesktopStateProvider>
	);
};
