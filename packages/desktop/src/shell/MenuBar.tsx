/**
 * @fileoverview MenuBar — a classic drop-down menu strip an app composes at
 * the top of its window content. Typed, self-contained, closes on click-away.
 * Decoupled from the window model: an app owns its own menu and handlers.
 */

import { useEffect, useRef, useState } from 'react';

/** A clickable menu item. */
export interface MenuAction {
	label: string;
	onSelect?: () => void;
	disabled?: boolean;
}

/** A divider between items. */
export interface MenuSeparator {
	separator: true;
}

/** One entry in a drop-down. */
export type MenuEntry = MenuAction | MenuSeparator;

/** A top-level menu with its drop-down items. */
export interface MenuDef {
	label: string;
	items: MenuEntry[];
}

const isSeparator = (entry: MenuEntry): entry is MenuSeparator => 'separator' in entry;

/** Renders a row of menus; one drop-down open at a time. */
export const MenuBar = ({ menu }: { menu: MenuDef[] }) => {
	const [openIndex, setOpenIndex] = useState<number | null>(null);
	const ref = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (openIndex === null) return undefined;
		const onDocPointerDown = (event: MouseEvent) => {
			if (ref.current && !ref.current.contains(event.target as Node)) setOpenIndex(null);
		};
		document.addEventListener('mousedown', onDocPointerDown);
		return () => document.removeEventListener('mousedown', onDocPointerDown);
	}, [openIndex]);

	return (
		<div className="menubar" role="menubar" ref={ref} data-testid="wb-menubar">
			{menu.map((group, index) => (
				<span className="menuitem-group" key={group.label}>
					<button
						type="button"
						className={`menuitem${openIndex === index ? ' is-open' : ''}`}
						aria-haspopup="menu"
						aria-expanded={openIndex === index}
						onClick={() => setOpenIndex(openIndex === index ? null : index)}
					>
						{group.label}
					</button>
					{openIndex === index ? (
						<div className="submenu" role="menu">
							{group.items.map((entry, entryIndex) =>
								isSeparator(entry) ? (
									// eslint-disable-next-line react/no-array-index-key
									<div key={`sep-${entryIndex}`} className="submenu-separator" role="separator" />
								) : (
									<button
										key={entry.label}
										type="button"
										role="menuitem"
										className="submenuitem"
										disabled={entry.disabled}
										onClick={() => {
											setOpenIndex(null);
											entry.onSelect?.();
										}}
									>
										{entry.label}
									</button>
								),
							)}
						</div>
					) : null}
				</span>
			))}
		</div>
	);
};
