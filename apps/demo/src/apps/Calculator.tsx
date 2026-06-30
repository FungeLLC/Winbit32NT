/**
 * @fileoverview Calculator — a button grid whose `=` runs the `calc_evaluate`
 * command on the bus. The very same command an MCP agent calls, so the GUI is
 * just one caller. Its expression persists per-window via isolated state.
 */

import { useCallback } from 'react';
import { useIsolatedState, type WindowComponentProps } from '@winbit32/desktop';

const KEYPAD = [
	['7', '8', '9', '/'],
	['4', '5', '6', '*'],
	['1', '2', '3', '-'],
	['0', '.', '=', '+'],
] as const;

export const Calculator = ({ windowId, run }: WindowComponentProps) => {
	const [expr, setExpr] = useIsolatedState<string>(windowId, 'expr', '');

	const press = useCallback(
		async (key: string): Promise<void> => {
			if (key === '=') {
				const result = await run('calc_evaluate', { expression: expr || '0' });
				setExpr(result.ok ? String(result.value) : 'Error');
				return;
			}
			setExpr((prev) => (prev === 'Error' ? key : prev + key));
		},
		[expr, run, setExpr],
	);

	return (
		<div className="calc">
			<input className="calc__display" value={expr} readOnly aria-label="Display" />
			<div className="calc__keys">
				<button type="button" className="calc__key calc__key--fn" onClick={() => setExpr('')}>
					C
				</button>
				<button type="button" className="calc__key calc__key--fn" onClick={() => setExpr((p) => p.slice(0, -1))}>
					⌫
				</button>
				<button type="button" className="calc__key calc__key--fn" onClick={() => setExpr((p) => `${p}(`)}>
					(
				</button>
				<button type="button" className="calc__key calc__key--fn" onClick={() => setExpr((p) => `${p})`)}>
					)
				</button>
				{KEYPAD.flat().map((key) => (
					<button
						key={key}
						type="button"
						className={`calc__key${key === '=' ? ' calc__key--eq' : ''}`}
						onClick={() => press(key)}
					>
						{key}
					</button>
				))}
			</div>
		</div>
	);
};
