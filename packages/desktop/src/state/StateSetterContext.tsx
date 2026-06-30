/**
 * @fileoverview StateSetter context — ref-backed maps of per-(window,key)
 * values and their setters, so isolated state can be read/written
 * synchronously without provoking renders. Tidied TS port of the original
 * `contexts/SetterContext`.
 */

import {
	createContext,
	useContext,
	useMemo,
	useRef,
	type ReactNode,
} from 'react';

/** A setter created by {@link "./isolatedHooks".useIsolatedState}. */
export type IsolatedSetter = (value: unknown, setAsFunction?: boolean, force?: boolean) => void;

export interface StateSetterContextValue {
	getState: (windowId: string, key: string) => unknown;
	setState: (windowId: string, key: string, state: unknown) => void;
	getSetter: (windowId: string, key: string) => IsolatedSetter | undefined;
	setSetter: (windowId: string, key: string, setter: IsolatedSetter) => void;
}

const StateSetterContext = createContext<StateSetterContextValue | null>(null);

const mapKey = (windowId: string, key: string): string => `${windowId}-${key}`;

/** Provides the ref-backed isolated-state maps to everything beneath it. */
export const StateSetterProvider = ({ children }: { children: ReactNode }) => {
	const stateMap = useRef(new Map<string, unknown>());
	const setterMap = useRef(new Map<string, IsolatedSetter>());

	const value = useMemo<StateSetterContextValue>(
		() => ({
			getState: (windowId, key) => stateMap.current.get(mapKey(windowId, key)),
			setState: (windowId, key, state) => {
				stateMap.current.set(mapKey(windowId, key), state);
			},
			getSetter: (windowId, key) => setterMap.current.get(mapKey(windowId, key)),
			setSetter: (windowId, key, setter) => {
				setterMap.current.set(mapKey(windowId, key), setter);
			},
		}),
		[],
	);

	return <StateSetterContext.Provider value={value}>{children}</StateSetterContext.Provider>;
};

/** Access the isolated-state maps. Throws outside a {@link StateSetterProvider}. */
export const useStateSetterContext = (): StateSetterContextValue => {
	const ctx = useContext(StateSetterContext);
	if (!ctx) throw new Error('useStateSetterContext must be used within a StateSetterProvider');
	return ctx;
};
