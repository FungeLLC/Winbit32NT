/**
 * @fileoverview The presentational WindowManager — renders the brain
 * (`useWindowManager`): draggable / resizable window frames, minimised-window
 * icons, and a context menu.
 *
 * The chrome is a faithful port of the original WINBIT32 window system
 * (Windows NT 3.51 / Program Manager era). It emits the *same* DOM and class
 * names the original does — `.window-manager > .window-border > .window >
 * (.title + .window-content)`, the `.taskbar`, the `.context-menu` — so
 * `desktop.css` (a straight port of the original `win3.css`) skins it exactly
 * like before. The one modern mash-up is an "AI" button in the title bar that
 * lists the window app's agent-callable commands.
 *
 * Drag and resize use plain pointer events (no react-draggable /
 * react-resizable, which lean on the deprecated findDOMNode); the maths lives
 * in `geometry.ts` and is unit-tested. The drag handle is the title text, and
 * all four corners resize — exactly as the original. `data-testid` hooks are
 * kept for the test suite; everything visible uses the original class names.
 *
 * Each window component receives {@link WindowComponentProps}, including
 * `run` — the command bus — so a window's buttons invoke the same commands an
 * MCP agent would.
 */

import {
	useCallback,
	useEffect,
	useRef,
	useState,
	useMemo,
	type KeyboardEvent as ReactKeyboardEvent,
	type MouseEvent as ReactMouseEvent,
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
import {
	clampPosition,
	resizeByCorner,
	type Box,
	type Corner,
	type Position,
	type Size,
} from './geometry.js';
import type {
	AgentSetupInfo,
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
	/** Wire the title-bar `?` help button. When omitted, the button is hidden. */
	onHelp?: (progName: string) => void;
	/** Agent set-up info (link + example config) shown in the AI panel. */
	agentSetup?: AgentSetupInfo;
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
	agentAccess: 'Agent Access (MCP)…',
	help: 'Help',
};

const DEFAULT_SIZE: Size = { width: 350, height: 400 };

/** Resolve a window's initial box, cascading when placement is `auto`
 * (the original's 5px-per-window diagonal). */
const resolvePlacement = (window: WindowInstance): Box => {
	const placement = window.initialPosition;
	const cascade = 5 + (window.zIndex % 40) * 5;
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
	const desktop = el?.closest('.winbit-desktop') as HTMLElement | null;
	if (!desktop) return null;
	return { width: desktop.clientWidth, height: desktop.clientHeight };
};

/** Pointer capture that tolerates an already-gone pointer. Browsers throw
 * NotFoundError when the pointer lifted between event dispatch and capture
 * (seen on fast double-clicks); losing capture is harmless, crashing is not. */
const capturePointer = (el: Element, pointerId: number): void => {
	try {
		el.setPointerCapture?.(pointerId);
	} catch {
		/* pointer already inactive */
	}
};

const releasePointer = (el: Element, pointerId: number): void => {
	try {
		el.releasePointerCapture?.(pointerId);
	} catch {
		/* pointer already inactive */
	}
};

/** The AI (agent access) panel: the window app's agent-callable commands,
 * plus (when provided) how to point an agent at this desktop's bus. */
const AgentPanel = ({
	appTitle,
	commands,
	setup,
}: {
	appTitle: string;
	commands: CommandDescriptor[];
	setup?: AgentSetupInfo;
}) => {
	const [copied, setCopied] = useState(false);
	const copyExample = useCallback(() => {
		if (!setup?.example) return;
		void navigator.clipboard?.writeText(setup.example).then(() => {
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		});
	}, [setup?.example]);

	return (
		<div className="agent-panel" data-testid="wb-aipanel" onMouseDown={(event) => event.stopPropagation()}>
			<div className="agent-panel__head">{appTitle} — agent commands</div>
			{commands.length === 0 ? (
				<div className="agent-panel__empty">No agent-callable commands.</div>
			) : (
				commands.map((command) => (
					<div key={command.name} className="agent-panel__cmd">
						<span className="agent-panel__name">{command.name}</span>
						<div>{command.description}</div>
					</div>
				))
			)}
			{setup && (setup.href || setup.example) ? (
				<div className="agent-panel__setup" data-testid="wb-aipanel-setup">
					{setup.href ? (
						<a href={setup.href} target="_blank" rel="noreferrer noopener">
							{setup.linkLabel ?? 'How to connect an agent'}
						</a>
					) : null}
					{setup.example ? (
						<>
							<pre className="agent-panel__example">{setup.example}</pre>
							<button type="button" className="agent-panel__copy" onClick={copyExample}>
								{copied ? 'Copied' : 'Copy example'}
							</button>
						</>
					) : null}
				</div>
			) : null}
		</div>
	);
};

interface WindowFrameProps {
	window: WindowInstance;
	isFront: boolean;
	commands: CommandDescriptor[];
	aiOpen: boolean;
	agentSetup?: AgentSetupInfo;
	onToggleAi: () => void;
	onFocus: () => void;
	onMinimize: () => void;
	onToggleMaximize: () => void;
	onClose: () => void;
	onHelp?: () => void;
	onContextMenu: (position: { x: number; y: number }) => void;
	children: ReactNode;
}

const CORNERS: Array<{ corner: Corner; className: string }> = [
	{ corner: 'se', className: 'bottomright handle' },
	{ corner: 'ne', className: 'topright handle' },
	{ corner: 'nw', className: 'topleft handle' },
	{ corner: 'sw', className: 'bottomleft handle' },
];

const WindowFrame = ({
	window,
	isFront,
	commands,
	aiOpen,
	agentSetup,
	onToggleAi,
	onFocus,
	onMinimize,
	onToggleMaximize,
	onClose,
	onHelp,
	onContextMenu,
	children,
}: WindowFrameProps) => {
	const [pos, setPos] = useState<Position>(() => {
		const p = resolvePlacement(window);
		return { x: p.x, y: p.y };
	});
	const [size, setSize] = useState<Size>(() => {
		const p = resolvePlacement(window);
		return { width: p.width, height: p.height };
	});

	const dragRef = useRef<{ startX: number; startY: number; origin: Position; bounds: Size | null } | null>(null);
	const resizeRef = useRef<{ corner: Corner; startX: number; startY: number; origin: Box; bounds: Size | null } | null>(
		null,
	);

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
			capturePointer(event.currentTarget, event.pointerId);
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
			setPos(
				drag.bounds
					? clampPosition(next, size, drag.bounds)
					: { x: Math.max(0, next.x), y: Math.max(0, next.y) },
			);
		},
		[size],
	);

	const endDrag = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
		dragRef.current = null;
		releasePointer(event.currentTarget, event.pointerId);
	}, []);

	const startResize = useCallback(
		(corner: Corner) => (event: ReactPointerEvent<HTMLDivElement>) => {
			event.stopPropagation();
			onFocus();
			resizeRef.current = {
				corner,
				startX: event.clientX,
				startY: event.clientY,
				origin: { ...pos, ...size },
				bounds: desktopBounds(event.currentTarget),
			};
			capturePointer(event.currentTarget, event.pointerId);
		},
		[onFocus, pos, size],
	);

	const onResize = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
		const resize = resizeRef.current;
		if (!resize) return;
		const box = resizeByCorner(
			resize.corner,
			resize.origin,
			event.clientX - resize.startX,
			event.clientY - resize.startY,
			undefined,
			resize.bounds ?? undefined,
		);
		setPos({ x: box.x, y: box.y });
		setSize({ width: box.width, height: box.height });
	}, []);

	const endResize = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
		resizeRef.current = null;
		releasePointer(event.currentTarget, event.pointerId);
	}, []);

	const stop = (fn: () => void) => (event: { stopPropagation: () => void }) => {
		event.stopPropagation();
		fn();
	};

	const onControlBox = (event: ReactMouseEvent<HTMLButtonElement>) => {
		const rect = event.currentTarget.getBoundingClientRect();
		onContextMenu({ x: rect.left, y: rect.bottom });
	};

	const titleBar = (
		<div className={`title ${isFront ? 'activewindow' : 'inactivewindow'}`}>
			<button
				type="button"
				className="button close contextbutton"
				aria-label="System menu"
				onPointerDown={(event) => event.stopPropagation()}
				onClick={onControlBox}
				onDoubleClick={stop(onClose)}
			>
				&#8212;
			</button>
			<div
				className="title-text"
				onPointerDown={startDrag}
				onPointerMove={onDrag}
				onPointerUp={endDrag}
				onPointerCancel={endDrag}
				onDoubleClick={onToggleMaximize}
				onClick={onFocus}
			>
				{window.title}
			</div>
			<div className="maxmin" onPointerDown={(event) => event.stopPropagation()}>
				<button
					type="button"
					className="button aibutton"
					aria-label="Agent access (MCP)"
					title="Agent access (MCP)"
					aria-expanded={aiOpen}
					onClick={stop(onToggleAi)}
				>
					AI
				</button>
				{onHelp ? (
					<button
						type="button"
						className="button help"
						aria-label="Help (F1)"
						title="Help (F1)"
						onClick={stop(onHelp)}
					>
						?
					</button>
				) : null}
				<button type="button" className="button min" aria-label="Minimise" onClick={stop(onMinimize)}>
					▼
				</button>
				<button
					type="button"
					className="button max"
					aria-label={window.maximized ? 'Restore' : 'Maximise'}
					onClick={stop(onToggleMaximize)}
				>
					{window.maximized ? '⬍' : '▲'}
				</button>
			</div>
		</div>
	);

	const outerProps = {
		'data-testid': 'wb-window',
		'data-progname': window.progName,
		onMouseDown: onFocus,
		onContextMenu: (event: ReactMouseEvent<HTMLDivElement>) => {
			event.preventDefault();
			onContextMenu({ x: event.clientX, y: event.clientY });
		},
	};

	const body = (
		<div className={`window${window.maximized ? ' maximised' : ''}`}>
			{titleBar}
			{aiOpen ? <AgentPanel appTitle={window.title} commands={commands} setup={agentSetup} /> : null}
			<div className="window-content">{children}</div>
		</div>
	);

	if (window.maximized) {
		return (
			<div
				className="maximised"
				style={{ zIndex: window.zIndex, display: window.minimized ? 'none' : 'flex' }}
				{...outerProps}
			>
				<div className="window-border" style={{ flexGrow: 1 }}>
					{body}
				</div>
			</div>
		);
	}

	return (
		<div
			className="window-border"
			style={{ zIndex: window.zIndex, left: pos.x, top: pos.y, display: window.minimized ? 'none' : 'flex' }}
			{...outerProps}
		>
			<div className="window-frame" style={{ width: size.width, height: size.height }}>
				{body}
			</div>
			{/* Corner grips anchor to .window-border's padding box (as the original,
			    where nothing between .window-border and the handles was positioned):
			    at -1px their outer edges sit ON the border's black line — invisible —
			    leaving only the classic short stubs crossing the grey frame ring
			    29px from each corner. Mounting them inside .window-frame instead
			    shifts them 2px inward and paints black L-lines in the ring. */}
			{CORNERS.map(({ corner, className }) => (
				<div
					key={corner}
					className={className}
					aria-hidden
					onPointerDown={startResize(corner)}
					onPointerMove={onResize}
					onPointerUp={endResize}
					onPointerCancel={endResize}
				/>
			))}
		</div>
	);
};

interface TaskbarProps {
	minimized: WindowInstance[];
	onRestore: (windowId: string) => void;
}

/** Minimised windows show as icons along the desktop foot (the classic look). */
const Taskbar = ({ minimized, onRestore }: TaskbarProps) => {
	if (minimized.length === 0) return null;
	return (
		<div className="taskbar" data-testid="wb-taskbar">
			{minimized.map((window) => (
				<div
					key={window.windowId}
					className="program-icon"
					style={{ width: 100, padding: 10 }}
					onClick={() => onRestore(window.windowId)}
					onDoubleClick={() => onRestore(window.windowId)}
				>
					<div style={{ fontSize: '2em' }}>{String(window.icon ?? '🪟')}</div>
					<div>{window.title}</div>
				</div>
			))}
		</div>
	);
};

/** Actions the control-menu can raise: window actions plus the mash-ups
 * (agent panel / help) that mirror the title-bar AI and `?` buttons. */
export type ControlMenuAction = ContextMenuAction | 'agent' | 'help';

interface ContextMenuProps {
	position: { x: number; y: number };
	labels: ContextMenuLabels;
	/** Show the "Agent Access (MCP)" item (a registry is present). */
	showAgent: boolean;
	/** Show the "Help" item (an `onHelp` handler is wired). */
	showHelp: boolean;
	onAction: (action: ControlMenuAction) => void;
	onClose: () => void;
}

const ContextMenu = ({ position, labels, showAgent, showHelp, onAction, onClose }: ContextMenuProps) => {
	const menuRef = useRef<HTMLDivElement>(null);

	// A separator (null) splits the window actions from the AI/help mash-ups.
	const items: Array<[ControlMenuAction, string] | null> = [
		['restore', labels.restore],
		['minimize', labels.minimize],
		['maximize', labels.maximize],
		['tile', labels.tile],
		['close', labels.close],
	];
	if (showAgent || showHelp) items.push(null);
	if (showAgent) items.push(['agent', labels.agentAccess]);
	if (showHelp) items.push(['help', labels.help]);

	// Keyboard navigation: focus the first item on open so the menu is usable
	// straight from the keyboard (Enter/Space on the control box lands here),
	// then arrows rove, Escape closes. Item buttons activate natively.
	const focusItem = useCallback((index: number) => {
		const buttons = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
		if (!buttons || buttons.length === 0) return;
		const wrapped = (index + buttons.length) % buttons.length;
		buttons[wrapped]?.focus();
	}, []);

	useEffect(() => {
		focusItem(0);
	}, [focusItem]);

	const onKeyDown = useCallback(
		(event: ReactKeyboardEvent<HTMLDivElement>) => {
			const buttons = Array.from(
				menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
			);
			const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
			if (event.key === 'ArrowDown') {
				event.preventDefault();
				focusItem(current + 1);
			} else if (event.key === 'ArrowUp') {
				event.preventDefault();
				focusItem(current - 1);
			} else if (event.key === 'Home') {
				event.preventDefault();
				focusItem(0);
			} else if (event.key === 'End') {
				event.preventDefault();
				focusItem(buttons.length - 1);
			} else if (event.key === 'Escape') {
				event.preventDefault();
				onClose();
			}
		},
		[focusItem, onClose],
	);

	return (
		<div
			ref={menuRef}
			className="context-menu"
			role="menu"
			data-testid="wb-contextmenu"
			style={{ left: position.x, top: position.y }}
			onKeyDown={onKeyDown}
		>
			{items.map((item, index) =>
				item === null ? (
					// eslint-disable-next-line react/no-array-index-key
					<div key={`sep-${index}`} className="context-sep" role="separator" aria-hidden />
				) : (
					<button
						key={item[0]}
						type="button"
						role="menuitem"
						className="context-item"
						onClick={() => onAction(item[0])}
					>
						{item[1]}
					</button>
				),
			)}
		</div>
	);
};

/** The desktop. Must be rendered within a `DesktopStateProvider`. */
export const WindowManager = (props: WindowManagerProps): ReactNode => {
	const { registry, className, labels, children, onHelp, agentSetup, ...options } = props;
	const wm = useWindowManager(options);

	// The AI (agent access) panel is a single-open affair lifted here so the
	// control-menu item and the title-bar AI button toggle the same panel.
	const [aiWindowId, setAiWindowId] = useState<string | null>(null);
	const toggleAi = useCallback(
		(windowId: string) => setAiWindowId((current) => (current === windowId ? null : windowId)),
		[],
	);

	const resolvedLabels = labels ?? DEFAULT_LABELS;

	// Route the control-menu's actions: the AI/help mash-ups are handled here
	// (they mirror the title-bar buttons); the rest go to the window brain.
	const onMenuAction = useCallback(
		(action: ControlMenuAction) => {
			const windowId = wm.state.contextMenu.windowId;
			if (action === 'agent') {
				if (windowId) setAiWindowId(windowId);
				wm.closeContextMenu();
				return;
			}
			if (action === 'help') {
				const target = wm.windows.find((w) => w.windowId === windowId);
				if (target && onHelp) onHelp(target.progName);
				wm.closeContextMenu();
				return;
			}
			wm.handleContextAction(action);
		},
		[wm, onHelp],
	);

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
		<div className={['winbit-desktop', className].filter(Boolean).join(' ')} data-testid="wb-desktop">
			{children != null ? <div className="desk-icons">{children}</div> : null}

			<div className="window-manager">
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
							aiOpen={aiWindowId === window.windowId}
							agentSetup={agentSetup}
							onToggleAi={() => toggleAi(window.windowId)}
							onFocus={() => wm.focus(window.windowId)}
							onMinimize={() => wm.minimize(window.windowId)}
							onToggleMaximize={() =>
								window.maximized ? wm.restore(window.windowId) : wm.maximize(window.windowId)
							}
							onClose={() => wm.close(window.windowId)}
							onHelp={onHelp ? () => onHelp(window.progName) : undefined}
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
			</div>

			{wm.state.contextMenu.visible ? (
				<>
					<div
						className="context-menu__backdrop"
						data-testid="wb-contextmenu-backdrop"
						style={{ position: 'fixed', inset: 0, zIndex: 99999 }}
						onMouseDown={wm.closeContextMenu}
					/>
					<ContextMenu
						position={wm.state.contextMenu.position}
						labels={resolvedLabels}
						showAgent={Boolean(registry)}
						showHelp={Boolean(onHelp)}
						onAction={onMenuAction}
						onClose={wm.closeContextMenu}
					/>
				</>
			) : null}
		</div>
	);
};
