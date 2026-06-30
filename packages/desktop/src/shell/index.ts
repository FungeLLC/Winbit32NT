/**
 * @fileoverview The desktop shell: the WindowManager brain (hook) and the
 * presentational WindowManager component + window-component contracts.
 */

export {
	useWindowManager,
	type ContextMenuAction,
	type WindowLifecycle,
	type UseWindowManagerOptions,
	type OpenOptions,
	type WindowManagerApi,
} from './useWindowManager.js';

export { WindowManager, type WindowManagerProps } from './WindowManager.js';

export type {
	WindowControl,
	WindowComponent,
	WindowComponentProps,
	ContextMenuLabels,
	WindowContentNode,
} from './types.js';
