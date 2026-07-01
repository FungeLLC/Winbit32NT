/**
 * @fileoverview ProgramGroup — one Program Manager group window, a straight
 * port of the original `ProgGroup`: a `.program-manager` flex-wrap of
 * `.program-icon` tiles that open on click.
 *
 * A group is hosted by Program Manager's *nested* WindowManager (the MDI), so
 * it is itself a draggable/resizable/minimisable sub-window — the proof that
 * sub-windows work. Its icons call the *parent* desktop's `open` (handed in via
 * `params.open`) so apps launch on the main desktop, not inside the group.
 */

import type { WindowComponentProps } from '@winbit32/desktop';

/** One launchable program shown as an icon in the group. */
export interface LauncherItem {
	progName: string;
	title: string;
	icon: string;
}

interface GroupParams {
	items?: LauncherItem[];
	label?: string;
	open?: (progName: string) => void;
}

const readParams = (params: unknown): GroupParams =>
	params && typeof params === 'object' ? (params as GroupParams) : {};

export const ProgramGroup = ({ params }: WindowComponentProps) => {
	const { items = [], label = 'Programs', open } = readParams(params);
	return (
		<div className="program-manager" role="group" aria-label={label}>
			{items.map((item) => (
				<div
					key={item.progName}
					className={`program-icon icon_${item.progName.split('.')[0]}`}
					style={{ width: 95, padding: 10, textAlign: 'center' }}
					title={item.title}
					onClick={() => open?.(item.progName)}
				>
					<div style={{ fontSize: '2em' }} aria-hidden>
						{item.icon}
					</div>
					<div style={{ marginTop: 5 }}>{item.title}</div>
				</div>
			))}
		</div>
	);
};
