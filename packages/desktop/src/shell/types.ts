/**
 * @fileoverview Contracts for the presentational shell: the props a window's
 * component receives, and the props the `WindowManager` component takes.
 *
 * A window component gets a tight, typed surface — crucially `run`, which
 * invokes a command on the bus. That is the PowerShell moment *in the UI*: a
 * button calls the very command an MCP agent would.
 */

import type { ComponentType, ReactNode } from 'react';
import type { CommandInput, CommandResult } from '@winbit32/command-bus';

import type { ProgramNode } from '../windowState/types.js';
import type { OpenOptions } from './useWindowManager.js';

/** A window's self-control surface, handed to its component. */
export interface WindowControl {
	windowId: string;
	close: () => void;
	minimize: () => void;
	maximize: () => void;
	restore: () => void;
	focus: () => void;
	isMaximized: boolean;
	isMinimized: boolean;
}

/** Props every window component receives. */
export interface WindowComponentProps {
	windowId: string;
	metadata: Record<string, unknown>;
	/** Static params declared on the program node. */
	params?: unknown;
	/** Self-control surface for this window. */
	window: WindowControl;
	/**
	 * Run a registered command via the bus. Never throws — resolves the
	 * structured {@link CommandResult} envelope (or a `no_registry` failure if
	 * the desktop was mounted without a registry).
	 */
	run: (commandName: string, input?: CommandInput) => Promise<CommandResult>;
	/** Open another window. */
	open: (program: string | ProgramNode, options?: OpenOptions) => void;
}

/** A renderable window app. */
export type WindowComponent = ComponentType<WindowComponentProps>;

/** Optional theming labels for the context menu (defaults provided). */
export interface ContextMenuLabels {
	close: string;
	restore: string;
	minimize: string;
	maximize: string;
	tile: string;
}

/** Anything renderable as window content when there's no `component`. */
export type WindowContentNode = ReactNode;
