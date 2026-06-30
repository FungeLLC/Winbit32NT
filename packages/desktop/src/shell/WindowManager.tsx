/**
 * @fileoverview The presentational WindowManager — renders the brain
 * (`useWindowManager`): window frames, taskbar and context menu.
 *
 * Deliberately minimal and self-contained: essential layout is inline so it
 * renders without any CSS import, while `wb-*` class hooks allow full
 * theming. Drag/resize (react-draggable / react-resizable in the original)
 * are a follow-up enhancement; the structure and behaviour are here.
 *
 * Each window component receives {@link WindowComponentProps}, including
 * `run` — the command bus — so a window's buttons invoke the same commands an
 * MCP agent would.
 */

import {
	useCallback,
	useMemo,
	type CSSProperties,
	type ReactNode,
} from 'react';
import type { CommandRegistry } from '@winbit32/command-bus';

import type { Manifest } from '../manifest/types.js';
import type { WindowInstance } from '../windowState/types.js';
import {
	useWindowManager,
	type ContextMenuAction,
	type WindowLifecycle,
} from './useWindowManager.js';
import type {
	ContextMenuLabels,
	WindowComponent,
	WindowComponentProps,
	WindowControl,
} from './types.js';

/** Props for the {@link WindowManager} component. */
export interface WindowManagerProps extends WindowLifecycle {
	/** The app manifest to open windows from. */
	programs: Manifest;
	/** Command bus backing window components' `run` (and the AI button). */
	registry?: CommandRegistry;
	/** Manager scope name; `'desktop'` (default) owns the URL hash + events. */
	name?: string;
	generateId?: () => string;
	onHashChange?: (progName: string) => void;
	listenForOpenEvents?: boolean;
	openDefaultPrograms?: boolean;
	/** Extra class on the desktop root. */
	className?: string;
	/** Context-menu labels (defaults to British-English labels). */
	labels?: ContextMenuLabels;
}

const DEFAULT_LABELS: ContextMenuLabels = {
	close: 'Close',
	restore: 'Restore',
	minimize: 'Minimise',
	maximize: 'Maximise',
	tile: 'Tile',
};

const DEFAULT_SIZE = { width: 360, height: 420 } as const;

/** Resolve a window's on-screen box, cascading when placement is `auto`. */
const resolvePlacement = (window: WindowInstance) => {
	const placement = window.initialPosition;
	const cascade = 8 + (window.zIndex % 16) * 6;
	const x = !placement || placement.x === 'auto' ? cascade : placement.x;
	const y = !placement || placement.y === 'auto' ? cascade : placement.y;
	return {
		x,
		y,
		width: placement?.width ?? DEFAULT_SIZE.width,
		height: placement?.height ?? DEFAULT_SIZE.height,
	};
};

interface WindowFrameProps {
	window: WindowInstance;
	isFront: boolean;
	onFocus: () => void;
	onMinimize: () => void;
	onToggleMaximize: () => void;
	onClose: () => void;
	onContextMenu: (position: { x: number; y: number }) => void;
	children: ReactNode;
}

const WindowFrame = ({
	window,
	isFront,
	onFocus,
	onMinimize,
	onToggleMaximize,
	onClose,
	onContextMenu,
	children,
}: WindowFrameProps) => {
	const placement = resolvePlacement(window);
	const base: CSSProperties = {
		position: 'absolute',
		zIndex: window.zIndex,
		display: window.minimized ? 'none' : 'flex',
		flexDirection: 'column',
		overflow: 'hidden',
	};
	const style: CSSProperties = window.maximized
		? { ...base, inset: 0 }
		: { ...base, left: placement.x, top: placement.y, width: placement.width, height: placement.height };

	const stop = (fn: () => void) => (event: { stopPropagation: () => void }) => {
		event.stopPropagation();
		fn();
	};

	return (
		<div
			className={[
				'wb-window',
				isFront ? 'wb-window--active' : '',
				window.maximized ? 'wb-window--max' : '',
			]
				.filter(Boolean)
				.join(' ')}
			style={style}
			data-testid="wb-window"
			data-progname={window.progName}
			onMouseDown={onFocus}
			onContextMenu={(event) => {
				event.preventDefault();
				onContextMenu({ x: event.clientX, y: event.clientY });
			}}
		>
			<div className="wb-titlebar">
				<span className="wb-titlebar__icon" aria-hidden>
					{String(window.icon ?? '🪟')}
				</span>
				<span className="wb-titlebar__title">{window.title}</span>
				<span className="wb-titlebar__controls">
					<button type="button" className="wb-btn wb-btn--min" aria-label="Minimise" onClick={stop(onMinimize)}>
						_
					</button>
					<button type="button" className="wb-btn wb-btn--max" aria-label="Maximise" onClick={stop(onToggleMaximize)}>
						▢
					</button>
					<button type="button" className="wb-btn wb-btn--close" aria-label="Close" onClick={stop(onClose)}>
						✕
					</button>
				</span>
			</div>
			<div className="wb-content" style={{ flex: 1, overflow: 'auto' }}>
				{children}
			</div>
		</div>
	);
};

interface TaskbarProps {
	minimized: WindowInstance[];
	onRestore: (windowId: string) => void;
}

const Taskbar = ({ minimized, onRestore }: TaskbarProps) => {
	if (minimized.length === 0) return null;
	return (
		<div className="wb-taskbar" data-testid="wb-taskbar">
			{minimized.map((window) => (
				<button
					key={window.windowId}
					type="button"
					className="wb-taskbar__item"
					onClick={() => onRestore(window.windowId)}
				>
					<span aria-hidden>{String(window.icon ?? '🪟')}</span> {window.title}
				</button>
			))}
		</div>
	);
};

interface ContextMenuProps {
	position: { x: number; y: number };
	labels: ContextMenuLabels;
	onAction: (action: ContextMenuAction) => void;
}

const ContextMenu = ({ position, labels, onAction }: ContextMenuProps) => {
	const items: Array<[ContextMenuAction, string]> = [
		['close', labels.close],
		['restore', labels.restore],
		['minimize', labels.minimize],
		['maximize', labels.maximize],
		['tile', labels.tile],
	];
	return (
		<div
			className="wb-contextmenu"
			role="menu"
			data-testid="wb-contextmenu"
			style={{ position: 'fixed', left: position.x, top: position.y, zIndex: 100000 }}
		>
			{items.map(([action, label]) => (
				<button
					key={action}
					type="button"
					role="menuitem"
					className="wb-contextmenu__item"
					onClick={() => onAction(action)}
				>
					{label}
				</button>
			))}
		</div>
	);
};

/** The desktop. Must be rendered within a `DesktopStateProvider`. */
export const WindowManager = (props: WindowManagerProps): ReactNode => {
	const { registry, className, labels, ...options } = props;
	const wm = useWindowManager(options);

	const run = useCallback<WindowComponentProps['run']>(
		(name, input) => {
			if (!registry) {
				return Promise.resolve({
					ok: false as const,
					error: {
						code: 'no_registry',
						command: name,
						message: 'WindowManager was mounted without a command registry',
					},
				});
			}
			return registry.execute(name, input);
		},
		[registry],
	);

	// Paint back-to-front so explicit z-index and DOM order agree.
	const ordered = useMemo(
		() => [...wm.windows].sort((a, b) => a.zIndex - b.zIndex),
		[wm.windows],
	);

	return (
		<div className={['wb-desktop', className].filter(Boolean).join(' ')} data-testid="wb-desktop">
			{ordered.map((window) => {
				const Component = window.component as WindowComponent | undefined;
				const isFront = wm.front?.windowId === window.windowId;
				const control: WindowControl = {
					windowId: window.windowId,
					close: () => wm.close(window.windowId),
					minimize: () => wm.minimize(window.windowId),
					maximize: () => wm.maximize(window.windowId),
					restore: () => wm.restore(window.windowId),
					focus: () => wm.focus(window.windowId),
					isMaximized: Boolean(window.maximized),
					isMinimized: Boolean(window.minimized),
				};

				return (
					<WindowFrame
						key={window.windowId}
						window={window}
						isFront={isFront}
						onFocus={() => wm.focus(window.windowId)}
						onMinimize={() => wm.minimize(window.windowId)}
						onToggleMaximize={() =>
							window.maximized ? wm.restore(window.windowId) : wm.maximize(window.windowId)
						}
						onClose={() => wm.close(window.windowId)}
						onContextMenu={(position) => wm.openContextMenu(position, window.windowId)}
					>
						{Component ? (
							<Component
								windowId={window.windowId}
								metadata={window.metadata}
								params={window.params}
								window={control}
								run={run}
								open={wm.open}
							/>
						) : (
							((window.content as ReactNode) ?? null)
						)}
					</WindowFrame>
				);
			})}

			<Taskbar minimized={wm.minimized} onRestore={wm.restore} />

			{wm.state.contextMenu.visible ? (
				<>
					<div
						className="wb-contextmenu__backdrop"
						data-testid="wb-contextmenu-backdrop"
						style={{ position: 'fixed', inset: 0, zIndex: 99999 }}
						onMouseDown={wm.closeContextMenu}
					/>
					<ContextMenu
						position={wm.state.contextMenu.position}
						labels={labels ?? DEFAULT_LABELS}
						onAction={wm.handleContextAction}
					/>
				</>
			) : null}
		</div>
	);
};
