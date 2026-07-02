/**
 * @fileoverview useWindowManager — the WindowManager "brain", decoupled.
 *
 * Wraps the pure window-state model with the open/close/focus/minimise/
 * maximise/tile/context-menu behaviour the original `WindowManager` component
 * carried, plus default-program opening and the global open-window event.
 *
 * The key tidy-up: the original hard-imported vault-scope cleanup
 * (`clearVaultScope`, `unregisterWindowParent`) from app services. Here those
 * are gone — apps pass `onWindowOpen` / `onWindowClose` lifecycle callbacks
 * and do their own cleanup, so the desktop core depends on no app.
 */

import { useCallback, useEffect, useReducer, useRef } from 'react';

import {
	addWindow,
	bringToFront,
	closeWindow as closeWindowAction,
	initialWindowManagerState,
	maximizeWindow as maximizeWindowAction,
	minimizeWindow as minimizeWindowAction,
	restoreWindow as restoreWindowAction,
	setContextMenu,
	setWindowMenu as setWindowMenuAction,
	tileWindows,
	windowReducer,
} from '../windowState/reducer.js';
import { createWindow } from '../windowState/windowFactory.js';
import { frontWindow, minimizedWindows } from '../windowState/selectors.js';
import type {
	Point,
	ProgramNode,
	WindowInstance,
	WindowManagerState,
	WindowMenu,
} from '../windowState/types.js';
import { findProgram } from '../manifest/registry.js';
import type { Manifest } from '../manifest/types.js';
import { useWindowData } from '../state/WindowDataContext.js';
import { OPEN_WINDOW_EVENT, type OpenWindowEventDetail } from '../events/openWindow.js';

const DESKTOP = 'desktop';

/** Actions the context menu can trigger against the context-clicked window. */
export type ContextMenuAction = 'close' | 'restore' | 'minimize' | 'maximize' | 'tile';

/** App-supplied window lifecycle hooks (where vault scoping etc. now live). */
export interface WindowLifecycle {
	onWindowOpen?: (window: WindowInstance) => void;
	onWindowClose?: (window: WindowInstance) => void;
}

/** Options for {@link useWindowManager}. */
export interface UseWindowManagerOptions extends WindowLifecycle {
	/** The app manifest this manager can open windows from. */
	programs: Manifest;
	/** This manager's scope name. `'desktop'` (default) owns the URL hash + events. */
	name?: string;
	/** Injectable window-id generator (tests pass a deterministic one). */
	generateId?: () => string;
	/** Called with the front window's progName when it changes (desktop owns the URL). */
	onHashChange?: (progName: string) => void;
	/** Listen for global `requestOpenWindow` events. Defaults to `name === 'desktop'`. */
	listenForOpenEvents?: boolean;
	/** Open programs flagged `defaultOpen` on mount. Defaults to `true`. */
	openDefaultPrograms?: boolean;
	/**
	 * Deep-link: open the program named by `location.hash` on mount and on
	 * `hashchange`. Defaults to `name === 'desktop'` (the desktop owns the URL).
	 */
	openFromHash?: boolean;
}

/** Options for {@link WindowManagerApi.open}. */
export interface OpenOptions {
	/** Metadata forwarded to the new window. */
	metadata?: Record<string, unknown>;
	/** Focus an existing window of the same `progName` instead of opening a duplicate. */
	reuse?: boolean;
}

/** The imperative surface returned by {@link useWindowManager}. */
export interface WindowManagerApi {
	state: WindowManagerState;
	windows: WindowInstance[];
	minimized: WindowInstance[];
	front: WindowInstance | null;
	open: (program: string | ProgramNode, options?: OpenOptions) => WindowInstance | undefined;
	close: (windowId: string) => void;
	focus: (windowId: string) => void;
	minimize: (windowId: string) => void;
	restore: (windowId: string) => void;
	maximize: (windowId: string) => void;
	tile: () => void;
	setMenu: (windowId: string, menu: WindowMenu) => void;
	openContextMenu: (position: Point, windowId: string) => void;
	closeContextMenu: () => void;
	handleContextAction: (action: ContextMenuAction) => void;
}

/** The WindowManager brain. Must be used within a `DesktopStateProvider`. */
export const useWindowManager = (options: UseWindowManagerOptions): WindowManagerApi => {
	const {
		programs,
		name = DESKTOP,
		generateId,
		onWindowOpen,
		onWindowClose,
		onHashChange,
		listenForOpenEvents = name === DESKTOP,
		openDefaultPrograms = true,
		openFromHash = name === DESKTOP,
	} = options;

	const [state, dispatch] = useReducer(windowReducer, initialWindowManagerState);
	const { setWindowContent } = useWindowData();

	// Live refs so event handlers and synchronous multi-opens never read stale
	// closures. Assigned during render (safe for refs).
	const stateRef = useRef(state);
	stateRef.current = state;
	const highestZRef = useRef(state.highestZIndex);
	highestZRef.current = state.highestZIndex;
	const programsRef = useRef(programs);
	programsRef.current = programs;
	const onOpenRef = useRef(onWindowOpen);
	onOpenRef.current = onWindowOpen;
	const onCloseRef = useRef(onWindowClose);
	onCloseRef.current = onWindowClose;
	const onHashRef = useRef(onHashChange);
	onHashRef.current = onHashChange;
	const idRef = useRef(generateId);
	idRef.current = generateId;

	const open = useCallback(
		(program: string | ProgramNode, openOptions: OpenOptions = {}): WindowInstance | undefined => {
			const { metadata, reuse = false } = openOptions;
			const resolved =
				typeof program === 'string' ? findProgram(programsRef.current, program) : program;
			if (!resolved) return undefined;

			if (reuse) {
				const existing = stateRef.current.windows.find((w) => w.progName === resolved.progName);
				if (existing) {
					dispatch(bringToFront(existing.windowId));
					return existing;
				}
			}

			const { window: created, nextZIndex } = createWindow(resolved, {
				metadata,
				highestZIndex: highestZRef.current,
				generateId: idRef.current,
			});
			highestZRef.current = nextZIndex; // bump now for synchronous multi-open
			dispatch(addWindow(created));
			onOpenRef.current?.(created);

			if (name === DESKTOP && !resolved.invisibleToHash) {
				onHashRef.current?.(resolved.progName);
			}
			return created;
		},
		[name],
	);

	const close = useCallback(
		(windowId: string): void => {
			const target = stateRef.current.windows.find((w) => w.windowId === windowId);
			if (!target || target.unCloseable) return;
			dispatch(closeWindowAction(windowId));
			setWindowContent(windowId, null); // free this window's isolated state
			onCloseRef.current?.(target);
		},
		[setWindowContent],
	);

	const focus = useCallback((windowId: string) => dispatch(bringToFront(windowId)), []);
	const minimize = useCallback((windowId: string) => dispatch(minimizeWindowAction(windowId)), []);
	const restore = useCallback((windowId: string) => dispatch(restoreWindowAction(windowId)), []);
	const maximize = useCallback((windowId: string) => dispatch(maximizeWindowAction(windowId)), []);
	const tile = useCallback(() => dispatch(tileWindows()), []);
	const setMenu = useCallback(
		(windowId: string, menu: WindowMenu) => dispatch(setWindowMenuAction(windowId, menu)),
		[],
	);

	const openContextMenu = useCallback(
		(position: Point, windowId: string) =>
			dispatch(setContextMenu({ visible: true, position, windowId })),
		[],
	);
	const closeContextMenu = useCallback(
		() => dispatch(setContextMenu({ ...stateRef.current.contextMenu, visible: false })),
		[],
	);

	const handleContextAction = useCallback(
		(action: ContextMenuAction): void => {
			if (action === 'tile') {
				tile();
			} else {
				const windowId = stateRef.current.contextMenu.windowId;
				if (windowId) {
					if (action === 'close') close(windowId);
					else if (action === 'restore') restore(windowId);
					else if (action === 'minimize') minimize(windowId);
					else if (action === 'maximize') maximize(windowId);
				}
			}
			dispatch(setContextMenu({ ...stateRef.current.contextMenu, visible: false }));
		},
		[tile, close, restore, minimize, maximize],
	);

	// Open default programs once on mount.
	const initializedRef = useRef(false);
	useEffect(() => {
		if (initializedRef.current || !openDefaultPrograms) return;
		initializedRef.current = true;
		for (const program of programsRef.current) {
			if (program.defaultOpen) open(program);
		}
	}, [openDefaultPrograms, open]);

	// Desktop-level listener for requestOpenWindow() from anywhere in the tree.
	useEffect(() => {
		if (!listenForOpenEvents || typeof window === 'undefined') return undefined;
		const handler = (event: Event): void => {
			const detail = (event as CustomEvent<OpenWindowEventDetail>).detail;
			if (!detail?.progName) return;
			open(detail.progName, { metadata: detail.metadata, reuse: true });
		};
		window.addEventListener(OPEN_WINDOW_EVENT, handler);
		return () => window.removeEventListener(OPEN_WINDOW_EVENT, handler);
	}, [listenForOpenEvents, open]);

	// Deep-linking: the desktop opens the program named by the URL hash on load
	// and whenever it changes. The slug carries no `.exe` (see programHashSlug);
	// findProgram matches either form and invisibleToHash programs are ignored.
	// The initial open is ref-guarded (like default programs above): StrictMode
	// re-runs mount effects before the first open has flushed into state, so
	// `reuse` alone cannot deduplicate it.
	const hashOpenedRef = useRef(false);
	useEffect(() => {
		if (!openFromHash || typeof window === 'undefined') return undefined;
		const openFromCurrentHash = (): void => {
			const slug = decodeURIComponent(window.location.hash.replace(/^#/, '')).trim();
			if (!slug) return;
			const program = findProgram(programsRef.current, slug);
			if (!program || program.invisibleToHash) return;
			open(program, { reuse: true });
		};
		if (!hashOpenedRef.current) {
			hashOpenedRef.current = true;
			openFromCurrentHash();
		}
		window.addEventListener('hashchange', openFromCurrentHash);
		return () => window.removeEventListener('hashchange', openFromCurrentHash);
	}, [openFromHash, open]);

	return {
		state,
		windows: state.windows,
		minimized: minimizedWindows(state),
		front: frontWindow(state),
		open,
		close,
		focus,
		minimize,
		restore,
		maximize,
		tile,
		setMenu,
		openContextMenu,
		closeContextMenu,
		handleContextAction,
	};
};
