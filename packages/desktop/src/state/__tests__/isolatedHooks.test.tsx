// @vitest-environment jsdom
import { useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';

import { DesktopStateProvider } from '../DesktopStateProvider.js';
import { useWindowData } from '../WindowDataContext.js';
import {
	useArrayState,
	useIsolatedReducer,
	useIsolatedRef,
	useIsolatedState,
} from '../isolatedHooks.js';

afterEach(cleanup);

const wrapper = ({ children }: { children: ReactNode }) => (
	<DesktopStateProvider>{children}</DesktopStateProvider>
);

describe('context guards', () => {
	it('useWindowData throws outside a provider', () => {
		// React logs the render-phase throw; silence it to keep output clean.
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(() => renderHook(() => useWindowData())).toThrow(/WindowDataProvider/);
		spy.mockRestore();
	});
});

describe('useIsolatedState', () => {
	it('returns the default, then updates on set', () => {
		const { result } = renderHook(() => useIsolatedState<string>('w1', 'k', 'A'), { wrapper });
		expect(result.current[0]).toBe('A');
		act(() => result.current[1]('A2'));
		expect(result.current[0]).toBe('A2');
	});

	it('isolates by windowId and by key', () => {
		const { result } = renderHook(
			() => ({
				a: useIsolatedState<string>('w1', 'k', 'A'),
				b: useIsolatedState<string>('w2', 'k', 'B'),
				c: useIsolatedState<number>('w1', 'other', 0),
			}),
			{ wrapper },
		);
		act(() => result.current.a[1]('A2'));
		expect(result.current.a[0]).toBe('A2');
		expect(result.current.b[0]).toBe('B');
		expect(result.current.c[0]).toBe(0);
	});

	it('supports functional updaters', () => {
		const { result } = renderHook(() => useIsolatedState<number>('w', 'n', 1), { wrapper });
		act(() => result.current[1]((n) => n + 5));
		expect(result.current[0]).toBe(6);
	});

	it('stores a function verbatim when setAsFunction is true', () => {
		const { result } = renderHook(
			() => useIsolatedState<(() => number) | null>('w', 'fn', null),
			{ wrapper },
		);
		const fn = () => 42;
		act(() => result.current[1](fn, true));
		expect(result.current[0]).toBe(fn);
	});

	it('persists a window’s value across unmount/remount', () => {
		const Probe = () => {
			const [v, setV] = useIsolatedState<string>('win', 'field', 'default');
			return (
				<>
					<span data-testid="val">{v}</span>
					<button onClick={() => setV('updated')}>set</button>
				</>
			);
		};
		const Harness = () => {
			const [mounted, setMounted] = useState(true);
			return (
				<DesktopStateProvider>
					{mounted ? <Probe /> : null}
					<button data-testid="toggle" onClick={() => setMounted((m) => !m)}>
						toggle
					</button>
				</DesktopStateProvider>
			);
		};

		render(<Harness />);
		expect(screen.getByTestId('val').textContent).toBe('default');
		fireEvent.click(screen.getByText('set'));
		expect(screen.getByTestId('val').textContent).toBe('updated');

		fireEvent.click(screen.getByTestId('toggle'));
		expect(screen.queryByTestId('val')).toBeNull();

		fireEvent.click(screen.getByTestId('toggle'));
		expect(screen.getByTestId('val').textContent).toBe('updated');
	});
});

describe('useIsolatedReducer', () => {
	type CountState = { n: number };
	type CountAction = { type: 'inc' } | { type: 'add'; by: number };
	const reducer = (s: CountState, a: CountAction): CountState =>
		a.type === 'inc' ? { n: s.n + 1 } : a.type === 'add' ? { n: s.n + a.by } : s;

	it('dispatches plain actions', () => {
		const { result } = renderHook(() => useIsolatedReducer('w', 'count', reducer, { n: 0 }), { wrapper });
		expect(result.current[0]).toEqual({ n: 0 });
		act(() => result.current[1]({ type: 'inc' }));
		expect(result.current[0]).toEqual({ n: 1 });
	});

	it('supports thunks with getState', () => {
		const { result } = renderHook(() => useIsolatedReducer('w', 'count', reducer, { n: 1 }), { wrapper });
		act(() =>
			result.current[1]((dispatch, getState) => {
				if (getState().n === 1) dispatch({ type: 'add', by: 10 });
			}),
		);
		expect(result.current[0]).toEqual({ n: 11 });
	});
});

describe('useArrayState', () => {
	it('appends, replaces and removes', () => {
		const { result } = renderHook(() => useArrayState<string>('w', 'items'), { wrapper });
		expect(result.current.array).toEqual([]);
		act(() => result.current.appendItem('a'));
		act(() => result.current.appendItem('b'));
		expect(result.current.array).toEqual(['a', 'b']);
		act(() => result.current.replaceItemAtIndex(0, 'A'));
		expect(result.current.array).toEqual(['A', 'b']);
		act(() => result.current.removeItemByIndex(0));
		expect(result.current.array).toEqual(['b']);
	});
});

describe('useIsolatedRef', () => {
	it('writes its value back to window content on unmount', () => {
		const RefProbe = () => {
			const ref = useIsolatedRef<string>('w', 'r', 'init');
			return <button onClick={() => { ref.current = 'X'; }}>mutate</button>;
		};
		const Reader = () => {
			const { getWindowContent } = useWindowData();
			return <span data-testid="content">{String(getWindowContent('w').r ?? 'none')}</span>;
		};
		const Harness = () => {
			const [mounted, setMounted] = useState(true);
			return (
				<DesktopStateProvider>
					{mounted ? <RefProbe /> : null}
					<Reader />
					<button data-testid="toggle" onClick={() => setMounted((m) => !m)}>
						toggle
					</button>
				</DesktopStateProvider>
			);
		};

		render(<Harness />);
		expect(screen.getByTestId('content').textContent).toBe('none');
		fireEvent.click(screen.getByText('mutate'));
		expect(screen.getByTestId('content').textContent).toBe('none');

		fireEvent.click(screen.getByTestId('toggle'));
		expect(screen.getByTestId('content').textContent).toBe('X');
	});
});
