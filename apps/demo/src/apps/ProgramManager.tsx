/**
 * @fileoverview Program Manager — the demo's shell and launcher. There are no
 * desktop icons: every app opens from here, the way the original WINBIT32 did.
 * A classic menu bar (File / Help) sits above a program group; each icon calls
 * `open(progName)` — the same entry point an agent-driven launch will use once
 * live-window control lands. The window is `unCloseable`: it is the shell.
 *
 * Structure and behaviour are a straight port of the original `ProgGroup`: a
 * `.program-manager` flex-wrap of `.program-icon` tiles that open on click. The
 * launchable programs arrive as `params.items` (declared on the manifest node)
 * so this component stays decoupled from the manifest itself.
 */

import { useMemo, useState } from 'react';
import { MenuBar, type MenuDef, type WindowComponentProps } from '@winbit32/desktop';

const REPO_URL = 'https://github.com/FungeLLC/Winbit32NT';

/** One launchable program shown as an icon in the group. */
export interface LauncherItem {
	progName: string;
	title: string;
	icon: string;
}

/** Read the `items` array off the node params, defensively. */
const readItems = (params: unknown): LauncherItem[] => {
	const items = (params as { items?: unknown } | undefined)?.items;
	return Array.isArray(items) ? (items as LauncherItem[]) : [];
};

export const ProgramManager = ({ params, open }: WindowComponentProps) => {
	const items = useMemo(() => readItems(params), [params]);
	const [showAbout, setShowAbout] = useState(false);

	const menu: MenuDef[] = [
		{
			label: 'File',
			items: [
				{
					label: 'Run…',
					onSelect: () => {
						const name = window.prompt('Type a program name to run:', 'notepad.exe');
						if (name && name.trim()) open(name.trim());
					},
				},
				{ separator: true },
				// The shell cannot exit — kept for the authentic menu shape.
				{ label: 'Exit', disabled: true },
			],
		},
		{
			label: 'Help',
			items: [
				{ label: 'Source Code…', onSelect: () => window.open(REPO_URL, '_blank', 'noopener') },
				{ separator: true },
				{ label: 'About Program Manager…', onSelect: () => setShowAbout(true) },
			],
		},
	];

	return (
		<>
			<MenuBar menu={menu} />
			<div className="program-manager" role="group" aria-label="Winbit32NT">
				{items.map((item) => (
					<div
						key={item.progName}
						className={`program-icon icon_${item.progName.split('.')[0]}`}
						style={{ width: 95, padding: 10, textAlign: 'center' }}
						title={item.title}
						onClick={() => open(item.progName)}
					>
						<div style={{ fontSize: '2em' }} aria-hidden>
							{item.icon}
						</div>
						<div style={{ marginTop: 5 }}>{item.title}</div>
					</div>
				))}
			</div>
			{showAbout ? (
				<div className="about-overlay" role="dialog" aria-label="About Program Manager">
					<div className="about-dialog">
						<div className="about-dialog__title">Winbit32NT — Program Manager</div>
						<p>An eternal 1994, with the features of today.</p>
						<p>
							Every icon here launches an app whose buttons and menus call the same commands an MCP
							agent can. One handler, two callers.
						</p>
						<div className="about-dialog__buttons">
							<button type="button" className="button-3d" onClick={() => setShowAbout(false)}>
								OK
							</button>
						</div>
					</div>
				</div>
			) : null}
		</>
	);
};
