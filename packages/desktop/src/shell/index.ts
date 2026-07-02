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

export {
	WindowManager,
	type WindowManagerProps,
	type ControlMenuAction,
} from './WindowManager.js';

export {
	MenuBar,
	type MenuDef,
	type MenuEntry,
	type MenuAction,
	type MenuSeparator,
} from './MenuBar.js';

export { DialogBox, type DialogBoxProps, type DialogButton } from './DialogBox.js';

export {
	clamp,
	clampPosition,
	resizeBox,
	resizeByCorner,
	MIN_WINDOW_SIZE,
	type Size,
	type Position,
	type Box,
	type Corner,
} from './geometry.js';

export type {
	WindowControl,
	WindowComponent,
	WindowComponentProps,
	ContextMenuLabels,
	AgentSetupInfo,
	WindowContentNode,
} from './types.js';
