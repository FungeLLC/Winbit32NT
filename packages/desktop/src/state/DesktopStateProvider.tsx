/**
 * @fileoverview Convenience provider nesting both state contexts the isolated
 * hooks require. Wrap the desktop (or a test) in this once.
 */

import { type ReactNode } from 'react';

import { WindowDataProvider } from './WindowDataContext.js';
import { StateSetterProvider } from './StateSetterContext.js';

/** Provides both the StateSetter and WindowData contexts. */
export const DesktopStateProvider = ({ children }: { children: ReactNode }) => (
	<StateSetterProvider>
		<WindowDataProvider>{children}</WindowDataProvider>
	</StateSetterProvider>
);
