/**
 * @fileoverview Per-window ("isolated") state hooks — the primitives the apps
 * build on. Each value is keyed by (windowId, key) and persists across window
 * remounts via the WindowData + StateSetter contexts. Faithful TS port of the
 * original `win/includes/customHooks`.
 *
 * `useIsolatedState`'s setter mirrors the original signature exactly —
 * `(value | updater, setAsFunction = false, force = false)` — so ported apps
 * behave identically.
 */

import {
	useCallback,
	useEffect,
	useReducer,
	useRef,
	useState,
	type MutableRefObject,
} from 'react';

import { useWindowData, type WindowContent } from './WindowDataContext.js';
import { useStateSetterContext, type IsolatedSetter } from './StateSetterContext.js';

/** Setter returned by {@link useIsolatedState}. */
export type IsolatedStateSetter<T> = (
	newValue: T | ((prev: T) => T),
	setAsFunction?: boolean,
	force?: boolean,
) => void;

const contentValue = (content: WindowContent, key: string): unknown => content[key];

/**
 * Window-scoped state. `defaultValue` is used literally when no value exists
 * (it is not called like `useState(() => …)`). Returns `[value, setValue]`.
 */
export function useIsolatedState<T>(
	windowId: string,
	key: string,
	defaultValue: T,
): [T, IsolatedStateSetter<T>] {
	const { getWindowContent, setWindowContent } = useWindowData();
	const { getState, setState, getSetter, setSetter } = useStateSetterContext();

	const valueRef = useRef<T>(defaultValue);

	const existingState = getState(windowId, key) as T | undefined;
	if (existingState === undefined) {
		const stored = contentValue(getWindowContent(windowId), key);
		valueRef.current = (stored !== undefined ? stored : defaultValue) as T;
		setState(windowId, key, valueRef.current);
	} else {
		valueRef.current = existingState;
	}

	let setStoredValue = getSetter(windowId, key) as IsolatedStateSetter<T> | undefined;
	if (!setStoredValue) {
		const setter: IsolatedStateSetter<T> = (newValue, setAsFunction = false, force = false) => {
			const resolved =
				typeof newValue === 'function' && !setAsFunction
					? (newValue as (prev: T) => T)(valueRef.current)
					: (newValue as T);
			if (resolved !== valueRef.current || force) {
				valueRef.current = resolved;
				setWindowContent(windowId, (prev) => ({ ...prev, [key]: resolved }));
				setState(windowId, key, resolved);
			}
		};
		setStoredValue = setter;
		setSetter(windowId, key, setter as IsolatedSetter);
	}

	useEffect(() => {
		if (existingState !== valueRef.current) {
			setWindowContent(windowId, (prev) => ({ ...prev, [key]: valueRef.current }));
			setState(windowId, key, valueRef.current);
		}
	}, [windowId, key, existingState, setWindowContent, setState]);

	return [valueRef.current, setStoredValue];
}

/** Window-scoped ref. Persists its current value back to content on unmount. */
export function useIsolatedRef<T>(
	windowId: string,
	key: string,
	defaultValue?: T,
): MutableRefObject<T> {
	const { getWindowContent, setWindowContent } = useWindowData();
	const ref = useRef<T>(
		(contentValue(getWindowContent(windowId), key) as T | undefined) ?? (defaultValue as T),
	);

	useEffect(() => {
		const stored = contentValue(getWindowContent(windowId), key);
		if (stored !== undefined && stored !== ref.current) ref.current = stored as T;

		return () => {
			if (contentValue(getWindowContent(windowId), key) !== ref.current) {
				setWindowContent(windowId, {
					...getWindowContent(windowId),
					[key]: ref.current,
				});
			}
		};
	}, [windowId, key, getWindowContent, setWindowContent]);

	return ref;
}

/** Window-scoped array with append / remove / replace helpers. */
export function useArrayState<T>(windowId: string, key: string) {
	const { getWindowContent, setWindowContent } = useWindowData();
	const [array, setArray] = useState<T[]>(
		() => (contentValue(getWindowContent(windowId), key) as T[] | undefined) ?? [],
	);

	// Persist to window content *after* the array changes. The original synced
	// from inside the state updater, which warns (setState during render of
	// another component); an effect is the correct place.
	const isFirstRender = useRef(true);
	useEffect(() => {
		if (isFirstRender.current) {
			isFirstRender.current = false;
			return;
		}
		setWindowContent(windowId, { [key]: array });
	}, [array, windowId, key, setWindowContent]);

	const appendItem = useCallback((item: T) => setArray((prev) => [...prev, item]), []);

	const removeItemByIndex = useCallback(
		(index: number) => setArray((prev) => [...prev.slice(0, index), ...prev.slice(index + 1)]),
		[],
	);

	const replaceItemAtIndex = useCallback(
		(index: number, item: T) =>
			setArray((prev) => [...prev.slice(0, index), item, ...prev.slice(index + 1)]),
		[],
	);

	return { array, appendItem, removeItemByIndex, replaceItemAtIndex };
}

/** A thunk action for {@link useIsolatedReducer} (redux-thunk style). */
export type IsolatedThunk<S, A> = (dispatch: IsolatedDispatch<S, A>, getState: () => S) => void;
/** Dispatch that also accepts thunks. */
export type IsolatedDispatch<S, A> = (action: A | IsolatedThunk<S, A>) => void;

/**
 * Window-scoped reducer with thunk support, persisting state to content.
 * Returns `[state, dispatch, getState]`.
 */
export function useIsolatedReducer<S, A>(
	windowId: string,
	key: string,
	reducer: (state: S, action: A) => S,
	initialState: S,
): [S, IsolatedDispatch<S, A>, () => S] {
	const { getWindowContent, setWindowContent } = useWindowData();
	const initialContent = contentValue(getWindowContent(windowId), key) as S | undefined;

	const [state, dispatch] = useReducer(
		reducer,
		initialContent !== undefined ? initialContent : initialState,
	);

	const updateCounterRef = useRef<[number, number]>([0, 0]);
	const getState = useCallback(() => state, [state]);

	useEffect(() => {
		if (updateCounterRef.current[0] !== updateCounterRef.current[1]) {
			setWindowContent(windowId, (prev) => ({ ...prev, [key]: state }));
			updateCounterRef.current[1] = updateCounterRef.current[0];
		}
	}, [windowId, key, state, setWindowContent]);

	const isolatedDispatch: IsolatedDispatch<S, A> = (action) => {
		if (typeof action === 'function') {
			(action as IsolatedThunk<S, A>)(isolatedDispatch, getState);
		} else {
			dispatch(action);
			updateCounterRef.current[0] += 1;
		}
	};

	return [state, isolatedDispatch, getState];
}
