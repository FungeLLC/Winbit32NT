/**
 * @fileoverview The desktop's React state layer: the per-window content store,
 * the ref-backed isolated-state maps, the combined provider, and the isolated
 * hooks apps build on.
 */

export { deepMerge, isPlainObject } from './deepMerge.js';

export {
	WindowDataProvider,
	useWindowData,
	type WindowContent,
	type WindowContentMap,
	type WindowContentUpdater,
	type WindowDataContextValue,
} from './WindowDataContext.js';

export {
	StateSetterProvider,
	useStateSetterContext,
	type IsolatedSetter,
	type StateSetterContextValue,
} from './StateSetterContext.js';

export { DesktopStateProvider } from './DesktopStateProvider.js';

export {
	useIsolatedState,
	useIsolatedRef,
	useArrayState,
	useIsolatedReducer,
	type IsolatedStateSetter,
	type IsolatedThunk,
	type IsolatedDispatch,
} from './isolatedHooks.js';
