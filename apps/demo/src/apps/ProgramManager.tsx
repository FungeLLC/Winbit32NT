/**
 * @fileoverview Program Manager — the demo's shell and launcher. There are no
 * desktop icons: every app opens from here, the way the original WINBIT32 did.
 *
 * A classic menu bar (File / Help) sits above a *nested* WindowManager — the
 * MDI workspace. Programs live in group sub-windows (here one "Accessories"
 * group holding the classic apps); each group is a real draggable / resizable /
 * minimisable window, which is the proof that sub-windows work. Group icons call
 * the parent desktop's `open` (handed down as a param) so apps launch on the
 * main desktop. The Program Manager window itself is `unCloseable`: it is the
 * shell.
 *
 * The launchable programs arrive as `params.items` (declared on the manifest
 * node) so this component stays decoupled from the manifest itself.
 */

import { useMemo, useState } from 'react';
import { MenuBar, WindowManager, type MenuDef, type Program, type WindowComponentProps } from '@winbit32/desktop';

import { ProgramGroup, type LauncherItem } from './ProgramGroup.js';

const REPO_URL = 'https://github.com/FungeLLC/Winbit32NT';

/** Read the `items` array off the node params, defensively. */
const readItems = (params: unknown): LauncherItem[] => {
	const items = (params as { items?: unknown } | undefined)?.items;
	return Array.isArray(items) ? (items as LauncherItem[]) : [];
};

const openHelp = () => window.open(`${REPO_URL}#readme`, '_blank', 'noopener');

export const ProgramManager = ({ params, open }: WindowComponentProps) => {
	const items = useMemo(() => readItems(params), [params]);
	const [showAbout, setShowAbout] = useState(false);

	// Program groups live in a nested WindowManager (the MDI). One "Accessories"
	// group holds the classic apps. Icons call the *parent* desktop's `open`
	// (baked into params) so apps open on the main desktop, not inside the group.
	const groups: Program[] = useMemo(
		() => [
			{
				progName: 'accessories.grp',
				title: 'Accessories',
				icon: '🗄️',
				component: ProgramGroup,
				defaultOpen: true,
				unCloseable: true,
				initialPosition: { x: 8, y: 8, width: 372, height: 236 },
				params: { items, label: 'Accessories', open },
			},
		],
		[items, open],
	);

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
			<div className="progman-workspace">
				<WindowManager programs={groups} name="progman" listenForOpenEvents={false} onHelp={openHelp} />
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
