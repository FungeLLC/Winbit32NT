/**
 * @fileoverview WindowData context — the per-window content store that
 * survives window remounts (minimise/restore). A tidied TS port of the
 * original `win/includes/WindowContext`, with `lodash/merge` swapped for the
 * local zero-dep {@link deepMerge}.
 */

import {
	createContext,
	useCallback,
	useContext,
	useMemo,
	useState,
	type ReactNode,
} from 'react';

import { deepMerge } from './deepMerge.js';

/** A single window's content bag. */
export type WindowContent = Record<string, unknown>;
/** All windows' content, keyed by windowId. */
export type WindowContentMap = Record<string, WindowContent>;

/**
 * Update to a window's content: an object to merge, `null` to clear the
 * window's entry, or an updater run against the current content (which may
 * itself return `null` to clear).
 */
export type WindowContentUpdater =
	| WindowContent
	| null
	| ((current: WindowContent) => WindowContent | null);

export interface WindowDataContextValue {
	setWindowContent: (windowId: string, newData: WindowContentUpdater) => void;
	getWindowContent: (windowId: string) => WindowContent;
}

const WindowDataContext = createContext<WindowDataContextValue | null>(null);

const EMPTY: WindowContent = Object.freeze({});

/** Provides the per-window content store to everything beneath it. */
export const WindowDataProvider = ({ children }: { children: ReactNode }) => {
	const [windowData, setWindowData] = useState<WindowContentMap>({});

	const setWindowContent = useCallback(
		(windowId: string, newData: WindowContentUpdater) => {
			setWindowData((prev) => {
				const current = prev[windowId] ?? EMPTY;
				const resolved =
					typeof newData === 'function' ? newData(current) : newData;

				if (resolved === current) return prev;

				if (resolved === null) {
					if (!(windowId in prev)) return prev;
					const { [windowId]: _removed, ...rest } = prev;
					return rest;
				}

				return { ...prev, [windowId]: deepMerge(current, resolved) };
			});
		},
		[],
	);

	const getWindowContent = useCallback(
		(windowId: string): WindowContent => windowData[windowId] ?? EMPTY,
		[windowData],
	);

	const value = useMemo(
		() => ({ setWindowContent, getWindowContent }),
		[setWindowContent, getWindowContent],
	);

	return <WindowDataContext.Provider value={value}>{children}</WindowDataContext.Provider>;
};

/** Access the window content store. Throws outside a {@link WindowDataProvider}. */
export const useWindowData = (): WindowDataContextValue => {
	const ctx = useContext(WindowDataContext);
	if (!ctx) throw new Error('useWindowData must be used within a WindowDataProvider');
	return ctx;
};
