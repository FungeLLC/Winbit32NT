/**
 * @fileoverview DialogBox — the classic modal dialog, a faithful port of the
 * original WINBIT32 `DialogBox.jsx`. Same DOM and class names —
 * `.dialog-wrapper > (.dialog-backdrop + .dialog-border > (.title +
 * .dialog-box > (.content + .dialog-buttons)))` — so `desktop.css` (the
 * win3.css port) skins it identically: navy frame, always-navy title bar with
 * the `—` control box, decorative corner marks, grey outset buttons.
 *
 * Tidied in the port: no portal (a `position: fixed` wrapper covers the
 * viewport from anywhere in the tree, and staying inside `.winbit-desktop`
 * keeps the scoped font/scrollbar styles), no react-draggable (the original
 * mounted it `disabled`), and keyboard handling is one document listener
 * (Enter → confirm, Escape → close) instead of per-input listeners.
 */

import { useEffect, type ReactNode } from 'react';

/** One dialog button. */
export interface DialogButton {
	label: string;
	onClick?: () => void;
}

/** Props for {@link DialogBox}. */
export interface DialogBoxProps {
	title?: string;
	/** Dim and click-block the desktop behind the dialog. Default `true`. */
	modal?: boolean;
	/** Rendered in the classic left icon cell (emoji or any node). */
	icon?: ReactNode;
	/** Custom buttons; when omitted, OK / Cancel wired to confirm / cancel. */
	buttons?: DialogButton[];
	/** Extra class on `.dialog-buttons`. */
	buttonClass?: string;
	/** Extra class on `.dialog-box`. */
	dialogClass?: string;
	/** Enter key / default OK. */
	onConfirm?: () => void;
	/** Backdrop click / default Cancel. */
	onCancel?: () => void;
	/** Escape key / the title-bar control box. */
	onClose?: () => void;
	children?: ReactNode;
}

/**
 * The classic modal dialog. Render it conditionally; it covers the viewport
 * while mounted.
 */
export const DialogBox = ({
	title = 'Dialog',
	modal = true,
	icon,
	buttons,
	buttonClass = '',
	dialogClass = '',
	onConfirm,
	onCancel,
	onClose,
	children,
}: DialogBoxProps): ReactNode => {
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent): void => {
			if (event.key === 'Escape') onClose?.();
			else if (event.key === 'Enter') onConfirm?.();
		};
		document.addEventListener('keydown', onKeyDown);
		return () => document.removeEventListener('keydown', onKeyDown);
	}, [onClose, onConfirm]);

	const renderedButtons: DialogButton[] =
		buttons && buttons.length > 0
			? buttons
			: [
					{ label: 'OK', onClick: onConfirm },
					{ label: 'Cancel', onClick: onCancel },
				];

	return (
		<div className={`dialog-wrapper${modal ? ' modal' : ''}`} data-testid="wb-dialog">
			{modal ? <div className="dialog-backdrop" onClick={onCancel} /> : null}
			<div className="dialog-border" role="dialog" aria-modal={modal} aria-label={title}>
				<div className="title">
					<button
						type="button"
						className="button close contextbutton"
						aria-label="Close dialog"
						onClick={onClose}
						onDoubleClick={onClose}
					>
						&#8212;
					</button>
					<div className="title-text">{title}</div>
				</div>
				<div className={`dialog-box ${dialogClass}`.trim()}>
					<div className="content">
						{icon != null ? <div className="icon">{icon}</div> : null}
						{children}
					</div>
					<div className={`dialog-buttons ${buttonClass}`.trim()}>
						{renderedButtons.map((button) => (
							<button key={button.label} type="button" onClick={button.onClick}>
								{button.label}
							</button>
						))}
					</div>
				</div>
				{/* Decorative corner marks, exactly as the original dialog markup. */}
				<div className="bottomright handle" aria-hidden />
				<div className="topright handle" aria-hidden />
				<div className="topleft handle" aria-hidden />
				<div className="bottomleft handle" aria-hidden />
			</div>
		</div>
	);
};
