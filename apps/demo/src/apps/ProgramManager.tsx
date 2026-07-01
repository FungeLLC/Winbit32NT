/**
 * @fileoverview Program Manager — the demo's shell and launcher. There are no
 * desktop icons: every app opens from here, the way the original WINBIT32 did.
 *
 * A classic menu bar (File / Help) sits above a *nested* WindowManager — the
 * MDI workspace. Programs live in group sub-windows, declared on the manifest
 * node as `params.groups`; each group is a real draggable / resizable /
 * minimisable window. As the original shipped, one group opens and the rest
 * start minimised — their `▦` icons sit along the foot of the workspace, the
 * classic Program Manager look (and the proof that sub-windows work). Group
 * icons call the parent desktop's `open` (handed down as a param) so apps
 * launch on the main desktop. The Program Manager window itself is
 * `unCloseable`: it is the shell.
 */

import { useMemo, useState } from 'react';
import {
	DialogBox,
	MenuBar,
	WindowManager,
	type MenuDef,
	type Program,
	type WindowComponentProps,
} from '@winbit32/desktop';

import { ProgramGroup, type LauncherItem } from './ProgramGroup.js';

const REPO_URL = 'https://github.com/FungeLLC/Winbit32NT';

/** One program group as declared on the manifest node. */
export interface ProgramGroupDef {
	/** Nested window id, e.g. `accessories.grp`. */
	name: string;
	label: string;
	/** Open on start; groups default to a minimised `▦` icon (the original look). */
	open?: boolean;
	items: LauncherItem[];
}

/** Read the `groups` array off the node params, defensively. */
const readGroups = (params: unknown): ProgramGroupDef[] => {
	const groups = (params as { groups?: unknown } | undefined)?.groups;
	return Array.isArray(groups) ? (groups as ProgramGroupDef[]) : [];
};

const openHelp = () => window.open(`${REPO_URL}#readme`, '_blank', 'noopener');

/** The classic group-window placement: first at 5,5, the rest cascading. */
const groupPlacement = (index: number) => ({
	x: 5 + index * 24,
	y: 5 + index * 20,
	width: 350,
	height: 250,
});

export const ProgramManager = ({ params, open }: WindowComponentProps) => {
	const groupDefs = useMemo(() => readGroups(params), [params]);
	const [showAbout, setShowAbout] = useState(false);

	// Each group becomes a window in the nested WindowManager (the MDI). Icons
	// call the *parent* desktop's `open` (baked into params) so apps open on
	// the main desktop, not inside the group.
	const groups: Program[] = useMemo(
		() =>
			groupDefs.map((group, index) => ({
				progName: group.name,
				title: group.label,
				icon: '▦',
				component: ProgramGroup,
				defaultOpen: true,
				minimized: group.open !== true,
				unCloseable: true,
				initialPosition: groupPlacement(index),
				params: { items: group.items, label: group.label, open },
			})),
		[groupDefs, open],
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
				<DialogBox
					title="About Program Manager"
					icon="💾"
					buttons={[{ label: 'OK', onClick: () => setShowAbout(false) }]}
					onConfirm={() => setShowAbout(false)}
					onCancel={() => setShowAbout(false)}
					onClose={() => setShowAbout(false)}
				>
					<div className="message" style={{ maxWidth: 320 }}>
						<b>Winbit32NT — Program Manager</b>
						<p>An eternal 1994, with the features of today.</p>
						<p>
							Every icon here launches an app whose buttons and menus call the same commands an MCP
							agent can. One handler, two callers.
						</p>
					</div>
				</DialogBox>
			) : null}
		</>
	);
};
