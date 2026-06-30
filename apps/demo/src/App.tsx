/**
 * @fileoverview The demo desktop. Builds the manifest, registers its commands
 * on a single command bus, and renders the WindowManager with launcher icons
 * on the desktop background. Click an icon to open an app; the windows drag,
 * resize, minimise, maximise and tile. Every app button runs a bus command —
 * the same surface an MCP agent would drive.
 */

import { useMemo } from 'react';
import { createCommandRegistry } from '@winbit32/command-bus';
import {
	DesktopStateProvider,
	WindowManager,
	registerManifestCommands,
	requestOpenWindow,
} from '@winbit32/desktop';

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
			>
				<div className="launcher">
					<p className="launcher__hint">Winbit32NT — click an icon to open an app</p>
					<div className="launcher__icons">
						{manifest.map((program) => (
							<button
								key={program.progName}
								type="button"
								className="wb-deskicon"
								onClick={() => requestOpenWindow(program.progName)}
							>
								<span className="wb-deskicon__glyph" aria-hidden>
									{String(program.icon ?? '🪟')}
								</span>
								<span className="wb-deskicon__label">{program.title}</span>
							</button>
						))}
					</div>
				</div>
			</WindowManager>
		</DesktopStateProvider>
	);
};
