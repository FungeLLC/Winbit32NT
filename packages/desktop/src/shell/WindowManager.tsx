/**
 * @fileoverview The presentational WindowManager — renders the brain
 * (`useWindowManager`): draggable / resizable window frames, minimised-window
 * icons, a context menu, and an optional desktop background layer.
 *
 * The chrome is Windows NT 3.51 (Program Manager era): a solid navy title bar
 * (white when inactive), a centred title, a left control-menu box (single-click
 * = menu, double-click = close, as NT did), ▼/▲ minimise/maximise, and the
 * modern mash-up — an "AI" button exposing the window app's agent commands.
 *
 * Drag and resize use plain pointer events (no react-draggable /
 * react-resizable, which lean on the deprecated findDOMNode); the maths lives
 * in `geometry.ts` and is unit-tested. Essential layout is inline so the
 * desktop renders without CSS; `wb-*` class hooks carry the theme.
 *
 * Each window component receives {@link WindowComponentProps}, including
 * `run` — the command bus — so a window's buttons invoke the same commands an
 * MCP agent would.
 */

import {
	useCallback,
	useMemo,
	useRef,
	useState,
	type CSSProperties,
	type PointerEvent as ReactPointerEvent,
	type ReactNode,
} from 'react';
import type { CommandDescriptor, CommandRegistry } from '@winbit32/command-bus';

import type { Manifest } from '../manifest/types.js';
import type { WindowInstance } from '../windowState/types.js';
import {
	useWindowManager,
	type ContextMenuAction,
	type WindowLifecycle,
} from './useWindowManager.js';
import { clampPosition, resizeBox, type Position, type Size } from './geometry.js';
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
	/** Rendered behind the windows — desktop wallpaper / launcher icons. */
	children?: ReactNode;
}

const DEFAULT_LABELS: ContextMenuLabels = {
	close: 'Close',
	restore: 'Restore',
	minimize: 'Minimise',
	maximize: 'Maximise',
	tile: 'Tile',
};

const DEFAULT_SIZE: Size = { width: 360, height: 420 };

/** Resolve a window's initial box, cascading when placement is `auto`. */
const resolvePlacement = (window: WindowInstance): Position & Size => {
	const placement = window.initialPosition;
	const cascade = 16 + (window.zIndex % 16) * 24;
	const x = !placement || placement.x === 'auto' ? cascade : placement.x;
	const y = !placement || placement.y === 'auto' ? cascade : placement.y;
	return {
		x,
		y,
		width: placement?.width ?? DEFAULT_SIZE.width,
		height: placement?.height ?? DEFAULT_SIZE.height,
	};
};

/** Read the desktop viewport size from any descendant element. */
const desktopBounds = (el: HTMLElement | null): Size | null => {
	const desktop = el?.closest('.wb-desktop') as HTMLElement | null;
	if (!desktop) return null;
	return { width: desktop.clientWidth, height: desktop.clientHeight };
};

/** The AI (agent access) panel: the window app's agent-callable commands. */
const AgentPanel = ({ appTitle, commands }: { appTitle: string; commands: CommandDescriptor[] }) => (
	<div className="wb-aipanel" data-testid="wb-aipanel" onMouseDown={(event) => event.stopPropagation()}>
		<div className="wb-aipanel__head">{appTitle} — agent commands</div>
		{commands.length === 0 ? (
			<div className="wb-aipanel__empty">No agent-callable commands.</div>
		) : (
			commands.map((command) => (
				<div key={command.name} className="wb-aipanel__cmd">
					<span className="wb-aipanel__name">{command.name}</span>
					<div>{command.description}</div>
				</div>
			))
		)}
	</div>
);

interface WindowFrameProps {
	window: WindowInstance;
	isFront: boolean;
	commands: CommandDescriptor[];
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
	commands,
	onFocus,
	onMinimize,
	onToggleMaximize,
	onClose,
	onContextMenu,
	children,
}: WindowFrameProps) => {
	const [aiOpen, setAiOpen] = useState(false);
	const seed = useMemo(() => resolvePlacement(window), [window.windowId]);
	const [pos, setPos] = useState<Position>({ x: seed.x, y: seed.y });
	const [size, setSize] = useState<Size>({ width: seed.width, height: seed.height });

	const dragRef = useRef<{ startX: number; startY: number; origin: Position; bounds: Size | null } | null>(null);
	const resizeRef = useRef<{ startX: number; startY: number; origin: Size; bounds: Size | null } | null>(null);

	const startDrag = useCallback(
		(event: ReactPointerEvent<HTMLDivElement>) => {
			if (window.maximized) return;
			onFocus();
			dragRef.current = {
				startX: event.clientX,
				startY: event.clientY,
				origin: pos,
				bounds: desktopBounds(event.currentTarget),
			};
			event.currentTarget.setPointerCapture?.(event.pointerId);
		},
		[window.maximized, onFocus, pos],
	);

	const onDrag = useCallback(
		(event: ReactPointerEvent<HTMLDivElement>) => {
			const drag = dragRef.current;
			if (!drag) return;
			const next: Position = {
				x: drag.origin.x + (event.clientX - drag.startX),
				y: drag.origin.y + (event.clientY - drag.startY),
			};
			setPos(drag.bounds ? clampPosition(next, size, drag.bounds) : { x: Math.max(0, next.x), y: Math.max(0, next.y) });
		},
		[size],
	);

	const endDrag = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
		dragRef.current = null;
		event.currentTarget.releasePointerCapture?.(event.pointerId);
	}, []);

	const startResize = useCallback(
		(event: ReactPointerEvent<HTMLDivElement>) => {
			event.stopPropagation();
			onFocus();
			resizeRef.current = {
				startX: event.clientX,
				startY: event.clientY,
				origin: size,
				bounds: desktopBounds(event.currentTarget),
			};
			event.currentTarget.setPointerCapture?.(event.pointerId);
		},
		[onFocus, size],
	);

	const onResize = useCallback(
		(event: ReactPointerEvent<HTMLDivElement>) => {
			const resize = resizeRef.current;
			if (!resize) return;
			const max = resize.bounds
				? { width: resize.bounds.width - pos.x, height: resize.bounds.height - pos.y }
				: undefined;
			setSize(resizeBox(resize.origin, event.clientX - resize.startX, event.clientY - resize.startY, undefined, max));
		},
		[pos.x, pos.y],
	);

	const endResize = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
		resizeRef.current = null;
		event.currentTarget.releasePointerCapture?.(event.pointerId);
	}, []);

	const base: CSSProperties = {
		position: 'absolute',
		zIndex: window.zIndex,
		display: window.minimized ? 'none' : 'flex',
		flexDirection: 'column',
	};
	const style: CSSProperties = window.maximized
		? { ...base, inset: 0 }
		: { ...base, left: pos.x, top: pos.y, width: size.width, height: size.height };

	const stop = (fn: () => void) => (event: { stopPropagation: () => void }) => {
		event.stopPropagation();
		fn();
	};

	// The left control-menu box: single-click opens the window's context menu
	// beneath it; double-click closes the window (as NT 3.51 did).
	const onControlBox = (event: ReactPointerEvent<HTMLButtonElement>) => {
		const rect = event.currentTarget.getBoundingClientRect();
		onContextMenu({ x: rect.left, y: rect.bottom });
	};

	return (
		<div
			className={['wb-window', isFront ? 'wb-window--active' : '', window.maximized ? 'wb-window--max' : '']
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
			<div className="wb-window__inner">
				<div
					className="wb-titlebar"
					onPointerDown={startDrag}
					onPointerMove={onDrag}
					onPointerUp={endDrag}
					onPointerCancel={endDrag}
				>
					<button
						type="button"
						className="wb-btn wb-btn--sys"
						aria-label="System menu"
						onPointerDown={(event) => event.stopPropagation()}
						onClick={onControlBox}
						onDoubleClick={stop(onClose)}
					>
						&#8212;
					</button>
					<span className="wb-titlebar__title" onDoubleClick={onToggleMaximize}>
						{window.title}
					</span>
					<span className="wb-titlebar__controls" onPointerDown={(event) => event.stopPropagation()}>
						<button
							type="button"
							className="wb-btn wb-btn--ai"
							aria-label="Agent access (MCP)"
							title="Agent access (MCP)"
							onClick={stop(() => setAiOpen((open) => !open))}
						>
							AI
						</button>
						<button type="button" className="wb-btn wb-btn--min" aria-label="Minimise" onClick={stop(onMinimize)}>
							▼
						</button>
						<button
							type="button"
							className="wb-btn wb-btn--max"
							aria-label={window.maximized ? 'Restore' : 'Maximise'}
							onClick={stop(onToggleMaximize)}
						>
							{window.maximized ? '⬍' : '▲'}
						</button>
					</span>
					{aiOpen ? <AgentPanel appTitle={window.title} commands={commands} /> : null}
				</div>
				<div className="wb-content">{children}</div>
			</div>
			{!window.maximized ? (
				<div
					className="wb-resize-handle"
					aria-hidden
					onPointerDown={startResize}
					onPointerMove={onResize}
					onPointerUp={endResize}
					onPointerCancel={endResize}
				/>
			) : null}
		</div>
	);
};

interface MinimizedIconsProps {
	minimized: WindowInstance[];
	onRestore: (windowId: string) => void;
}

/** Minimised windows sit as icons along the desktop foot (NT 3.51 style). */
const MinimizedIcons = ({ minimized, onRestore }: MinimizedIconsProps) => {
	if (minimized.length === 0) return null;
	return (
		<div className="wb-taskbar" data-testid="wb-taskbar">
			{minimized.map((window) => (
				<button
					key={window.windowId}
					type="button"
					className="wb-taskbar__item"
					onDoubleClick={() => onRestore(window.windowId)}
					onClick={() => onRestore(window.windowId)}
				>
					<span aria-hidden>{String(window.icon ?? '🪟')}</span>
					<span>{window.title}</span>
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
	const { registry, className, labels, children, ...options } = props;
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
	const ordered = useMemo(() => [...wm.windows].sort((a, b) => a.zIndex - b.zIndex), [wm.windows]);

	return (
		<div className={['wb-desktop', className].filter(Boolean).join(' ')} data-testid="wb-desktop">
			{children != null ? (
				<div className="wb-desktop__background" data-testid="wb-desktop-background">
					{children}
				</div>
			) : null}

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

				const commands = registry ? registry.list({ app: window.progName, agentExposed: true }) : [];

				return (
					<WindowFrame
						key={window.windowId}
						window={window}
						isFront={isFront}
						commands={commands}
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

			<MinimizedIcons minimized={wm.minimized} onRestore={wm.restore} />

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
