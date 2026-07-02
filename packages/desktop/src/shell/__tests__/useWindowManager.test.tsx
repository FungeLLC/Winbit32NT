// @vitest-environment jsdom
import { type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

import { DesktopStateProvider } from '../../state/DesktopStateProvider.js';
import { requestOpenWindow } from '../../events/openWindow.js';
import { useWindowManager, type UseWindowManagerOptions } from '../useWindowManager.js';
import type { Manifest } from '../../manifest/types.js';

afterEach(cleanup);

const programs: Manifest = [
	{ progName: 'cosign.exe', title: 'Cosigner', icon: '🤝' },
	{ progName: 'notes.exe', title: 'Notes', defaultOpen: true },
	{ progName: 'clock.exe', title: 'Clock', invisibleToHash: true },
	{ progName: 'sys.exe', title: 'System', unCloseable: true },
];

const wrapper = ({ children }: { children: ReactNode }) => (
	<DesktopStateProvider>{children}</DesktopStateProvider>
);

let idCounter = 0;
const newId = () => `w${++idCounter}`;
beforeEach(() => {
	idCounter = 0;
});

const setup = (opts: Partial<UseWindowManagerOptions> = {}) =>
	renderHook(
		() =>
			useWindowManager({
				programs,
				generateId: newId,
				openDefaultPrograms: false,
				openFromHash: false,
				...opts,
			}),
		{ wrapper },
	);

describe('useWindowManager — open', () => {
	it('opens a window by progName and focuses it', () => {
		const { result } = setup();
		let win;
		act(() => {
			win = result.current.open('cosign.exe');
		});
		expect(win?.progName).toBe('cosign.exe');
		expect(result.current.windows).toHaveLength(1);
		expect(result.current.front?.windowId).toBe(win?.windowId);
	});

	it('returns undefined for an unknown progName', () => {
		const { result } = setup();
		let win: unknown = 'sentinel';
		act(() => {
			win = result.current.open('nope.exe');
		});
		expect(win).toBeUndefined();
		expect(result.current.windows).toHaveLength(0);
	});

	it('reuse focuses an existing window instead of duplicating', () => {
		const { result } = setup();
		act(() => {
			result.current.open('cosign.exe');
		});
		act(() => {
			result.current.open('cosign.exe');
		});
		expect(result.current.windows).toHaveLength(2);
		act(() => {
			result.current.open('cosign.exe', { reuse: true });
		});
		expect(result.current.windows).toHaveLength(2);
	});

	it('gives synchronously-opened windows distinct z-indices', () => {
		const { result } = setup();
		act(() => {
			result.current.open('cosign.exe');
			result.current.open('notes.exe');
		});
		const zs = result.current.windows.map((w) => w.zIndex);
		expect(new Set(zs).size).toBe(2);
	});

	it('opens defaultOpen programs on mount', () => {
		const { result } = setup({ openDefaultPrograms: true });
		expect(result.current.windows.map((w) => w.progName)).toEqual(['notes.exe']);
	});
});

describe('useWindowManager — lifecycle + close', () => {
	it('invokes onWindowOpen/onWindowClose and frees state on close', () => {
		const onWindowOpen = vi.fn();
		const onWindowClose = vi.fn();
		const { result } = setup({ onWindowOpen, onWindowClose });
		let win!: { windowId: string };
		act(() => {
			win = result.current.open('cosign.exe')!;
		});
		expect(onWindowOpen).toHaveBeenCalledWith(expect.objectContaining({ progName: 'cosign.exe' }));
		act(() => {
			result.current.close(win.windowId);
		});
		expect(result.current.windows).toHaveLength(0);
		expect(onWindowClose).toHaveBeenCalledWith(expect.objectContaining({ windowId: win.windowId }));
	});

	it('refuses to close an unCloseable window', () => {
		const { result } = setup();
		let win!: { windowId: string };
		act(() => {
			win = result.current.open('sys.exe')!;
		});
		act(() => {
			result.current.close(win.windowId);
		});
		expect(result.current.windows).toHaveLength(1);
	});
});

describe('useWindowManager — hash', () => {
	it('reports the front progName on the desktop, skipping invisibleToHash', () => {
		const onHashChange = vi.fn();
		const { result } = setup({ onHashChange });
		act(() => {
			result.current.open('cosign.exe');
		});
		expect(onHashChange).toHaveBeenCalledWith('cosign.exe');
		onHashChange.mockClear();
		act(() => {
			result.current.open('clock.exe');
		});
		expect(onHashChange).not.toHaveBeenCalled();
	});

	it('does not report hash for non-desktop managers', () => {
		const onHashChange = vi.fn();
		const { result } = setup({ name: 'container', onHashChange, listenForOpenEvents: false });
		act(() => {
			result.current.open('cosign.exe');
		});
		expect(onHashChange).not.toHaveBeenCalled();
	});
});

describe('useWindowManager — deep-linking from the URL hash', () => {
	afterEach(() => {
		window.location.hash = '';
	});

	it('opens the program named by the hash on mount — slug carries no .exe', () => {
		window.location.hash = '#cosign';
		const { result } = setup({ openFromHash: true });
		expect(result.current.windows.map((w) => w.progName)).toEqual(['cosign.exe']);
	});

	it('still accepts a legacy .exe hash', () => {
		window.location.hash = '#cosign.exe';
		const { result } = setup({ openFromHash: true });
		expect(result.current.windows.map((w) => w.progName)).toEqual(['cosign.exe']);
	});

	it('opens (with reuse) when the hash changes after load', () => {
		const { result } = setup({ openFromHash: true });
		expect(result.current.windows).toHaveLength(0);
		act(() => {
			window.location.hash = '#cosign';
			window.dispatchEvent(new Event('hashchange'));
		});
		expect(result.current.windows.map((w) => w.progName)).toEqual(['cosign.exe']);
		act(() => {
			window.dispatchEvent(new Event('hashchange'));
		});
		expect(result.current.windows).toHaveLength(1);
	});

	it('ignores invisibleToHash programs and unknown slugs', () => {
		window.location.hash = '#clock';
		const first = setup({ openFromHash: true });
		expect(first.result.current.windows).toHaveLength(0);
		first.unmount();

		window.location.hash = '#no-such-app';
		const second = setup({ openFromHash: true });
		expect(second.result.current.windows).toHaveLength(0);
	});
});

describe('useWindowManager — focus/minimise/maximise/tile', () => {
	it('moves focus, minimises, restores, maximises and tiles', () => {
		const { result } = setup();
		let a!: { windowId: string };
		let b!: { windowId: string };
		act(() => {
			a = result.current.open('cosign.exe')!;
		});
		act(() => {
			b = result.current.open('notes.exe')!;
		});
		expect(result.current.front?.windowId).toBe(b.windowId);

		act(() => result.current.focus(a.windowId));
		expect(result.current.front?.windowId).toBe(a.windowId);

		act(() => result.current.minimize(a.windowId));
		expect(result.current.minimized.map((w) => w.windowId)).toContain(a.windowId);

		act(() => result.current.restore(a.windowId));
		expect(result.current.front?.windowId).toBe(a.windowId);
		expect(result.current.minimized).toHaveLength(0);

		act(() => result.current.maximize(a.windowId));
		expect(result.current.windows.find((w) => w.windowId === a.windowId)?.maximized).toBe(true);

		act(() => result.current.tile());
		expect(result.current.windows.every((w) => !w.maximized)).toBe(true);
	});
});

describe('useWindowManager — context menu', () => {
	it('opens, acts on the context window and closes', () => {
		const { result } = setup();
		let a!: { windowId: string };
		act(() => {
			a = result.current.open('cosign.exe')!;
		});
		act(() => result.current.openContextMenu({ x: 5, y: 6 }, a.windowId));
		expect(result.current.state.contextMenu).toEqual({
			visible: true,
			position: { x: 5, y: 6 },
			windowId: a.windowId,
		});

		act(() => result.current.handleContextAction('minimize'));
		expect(result.current.state.contextMenu.visible).toBe(false);
		expect(result.current.minimized.map((w) => w.windowId)).toContain(a.windowId);
	});
});

describe('useWindowManager — global open-window event', () => {
	it('opens (and reuses) windows from requestOpenWindow', () => {
		const { result } = setup();
		act(() => requestOpenWindow('cosign.exe'));
		expect(result.current.windows.map((w) => w.progName)).toEqual(['cosign.exe']);
		act(() => requestOpenWindow('cosign.exe'));
		expect(result.current.windows).toHaveLength(1);
	});
});
