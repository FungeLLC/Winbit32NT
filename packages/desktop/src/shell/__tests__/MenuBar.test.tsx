// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { MenuBar, type MenuDef } from '../MenuBar.js';

afterEach(cleanup);

describe('MenuBar', () => {
	it('opens a drop-down and fires the item handler, then closes', () => {
		const onNew = vi.fn();
		const menu: MenuDef[] = [
			{ label: 'File', items: [{ label: 'New', onSelect: onNew }, { separator: true }, { label: 'Exit' }] },
		];
		render(<MenuBar menu={menu} />);

		expect(screen.queryByRole('menuitem', { name: 'New' })).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'File' }));
		fireEvent.click(screen.getByRole('menuitem', { name: 'New' }));

		expect(onNew).toHaveBeenCalledOnce();
		expect(screen.queryByRole('menuitem', { name: 'New' })).toBeNull();
	});

	it('does not fire a disabled item', () => {
		const onSave = vi.fn();
		const menu: MenuDef[] = [{ label: 'File', items: [{ label: 'Save', disabled: true, onSelect: onSave }] }];
		render(<MenuBar menu={menu} />);
		fireEvent.click(screen.getByRole('button', { name: 'File' }));
		fireEvent.click(screen.getByRole('menuitem', { name: 'Save' }));
		expect(onSave).not.toHaveBeenCalled();
	});

	it('closes on click-away', () => {
		const menu: MenuDef[] = [{ label: 'File', items: [{ label: 'New' }] }];
		render(<MenuBar menu={menu} />);
		fireEvent.click(screen.getByRole('button', { name: 'File' }));
		expect(screen.getByRole('menuitem', { name: 'New' })).toBeTruthy();
		fireEvent.mouseDown(document.body);
		expect(screen.queryByRole('menuitem', { name: 'New' })).toBeNull();
	});
});
