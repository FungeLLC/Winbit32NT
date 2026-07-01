// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { DialogBox } from '../DialogBox.js';

afterEach(cleanup);

describe('DialogBox', () => {
	it('renders the classic dialog chrome with custom buttons', () => {
		const onOk = vi.fn();
		render(
			<DialogBox title="About" buttons={[{ label: 'OK', onClick: onOk }]}>
				<div className="message">Hello</div>
			</DialogBox>,
		);

		const dialog = screen.getByRole('dialog', { name: 'About' });
		expect(dialog.className).toContain('dialog-border');
		expect(dialog.querySelector('.title .title-text')?.textContent).toBe('About');
		expect(dialog.querySelectorAll('.handle')).toHaveLength(4);

		fireEvent.click(screen.getByRole('button', { name: 'OK' }));
		expect(onOk).toHaveBeenCalledOnce();
	});

	it('defaults to OK/Cancel wired to onConfirm/onCancel', () => {
		const onConfirm = vi.fn();
		const onCancel = vi.fn();
		render(
			<DialogBox onConfirm={onConfirm} onCancel={onCancel}>
				<div className="message">Sure?</div>
			</DialogBox>,
		);
		fireEvent.click(screen.getByRole('button', { name: 'OK' }));
		fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(onConfirm).toHaveBeenCalledOnce();
		expect(onCancel).toHaveBeenCalledOnce();
	});

	it('handles Escape (close), Enter (confirm) and backdrop click (cancel)', () => {
		const onConfirm = vi.fn();
		const onCancel = vi.fn();
		const onClose = vi.fn();
		const { container } = render(
			<DialogBox onConfirm={onConfirm} onCancel={onCancel} onClose={onClose} buttons={[{ label: 'OK' }]}>
				<div className="message">Keys</div>
			</DialogBox>,
		);

		fireEvent.keyDown(document, { key: 'Escape' });
		expect(onClose).toHaveBeenCalledOnce();

		fireEvent.keyDown(document, { key: 'Enter' });
		expect(onConfirm).toHaveBeenCalledOnce();

		const backdrop = container.querySelector('.dialog-backdrop');
		expect(backdrop).not.toBeNull();
		fireEvent.click(backdrop as Element);
		expect(onCancel).toHaveBeenCalledOnce();

		// The title-bar control box closes too.
		fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
		expect(onClose).toHaveBeenCalledTimes(2);
	});

	it('omits the backdrop when not modal', () => {
		const { container } = render(
			<DialogBox modal={false} buttons={[{ label: 'OK' }]}>
				<div className="message">Non-modal</div>
			</DialogBox>,
		);
		expect(container.querySelector('.dialog-backdrop')).toBeNull();
	});
});
