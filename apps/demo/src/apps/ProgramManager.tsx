/**
 * @fileoverview Program Manager — the demo's shell and launcher. There are no
 * desktop icons: every app opens from here, the way NT 3.51 did. A classic
 * menu bar (File / Help) sits above a program group of double-click icons;
 * each icon calls `open(progName)` — the same entry point an agent-driven
 * launch will use once live-window control lands. The window is `unCloseable`:
 * it is the shell.
 *
 * The launchable programs arrive as `params.items` (declared on the manifest
 * node) so this component stays decoupled from the manifest itself.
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
	const [selected, setSelected] = useState<string | null>(null);
	const [showAbout, setShowAbout] = useState(false);

	const menu: MenuDef[] = [
		{
			label: 'File',
			items: [
				{
					label: 'Run…',
					onSelect: () => {
						const name = window.prompt('Type a program name to run:', selected ?? 'notepad.exe');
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
		<div className="progman">
			<MenuBar menu={menu} />
			<div className="progman__body">
				<div className="progman__group" role="group" aria-label="Winbit32NT">
					<div className="progman__group-title">Winbit32NT</div>
					<div className="progman__icons">
						{items.map((item) => (
							<button
								key={item.progName}
								type="button"
								className={`progman__icon${selected === item.progName ? ' is-selected' : ''}`}
								title={`${item.title} — double-click to open`}
								onClick={() => setSelected(item.progName)}
								onDoubleClick={() => open(item.progName)}
								onKeyDown={(event) => {
									if (event.key === 'Enter' || event.key === ' ') {
										event.preventDefault();
										open(item.progName);
									}
								}}
							>
								<span className="progman__icon-glyph" aria-hidden>
									{item.icon}
								</span>
								<span className="progman__icon-label">{item.title}</span>
							</button>
						))}
					</div>
				</div>
			</div>
			{showAbout ? (
				<div className="progman__about" role="dialog" aria-label="About Program Manager">
					<div className="progman__about-box">
						<div className="progman__about-title">Winbit32NT — Program Manager</div>
						<p>An eternal 1994, with the features of today.</p>
						<p>
							Every icon here launches an app whose buttons and menus call the same commands an MCP
							agent can. One handler, two callers.
						</p>
						<button type="button" className="wb-push" onClick={() => setShowAbout(false)}>
							OK
						</button>
					</div>
				</div>
			) : null}
		</div>
	);
};
