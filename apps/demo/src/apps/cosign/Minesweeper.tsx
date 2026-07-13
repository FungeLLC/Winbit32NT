/**
 * @fileoverview Minesweeper rendering — the 7-segment LCD counters, the
 * smiley button and the board grid, ported from the original WINBIT32
 * `cosigner/Minesweeper.jsx`. The visual trick is unchanged: the Cosigner
 * help text sits behind the cell buttons, so flood-revealed regions expose
 * fragments of the manual as you clear the board.
 */

import type { CSSProperties } from 'react';

import type { MsGrid } from './minesweeper.js';

/** Classic system font stack for the board (from the original ui.js). */
const SYS_FONT = '"MS Sans Serif", "Segoe UI", Tahoma, sans-serif';

/** Cell edge in px (from the original ui.js). */
export const CELL_SIZE = 24;

/** The classic per-count digit colours. */
const NUM_COLOURS: Record<number, string> = {
	1: '#0000ff', 2: '#007b00', 3: '#ff0000', 4: '#00007b',
	5: '#7b0000', 6: '#007b7b', 7: '#000000', 8: '#808080',
};

// ── Seven-Segment LCD ───────────────────────────────────────────────

const SEGMENT_MAP: Record<number, number[]> = {
	0: [1, 1, 1, 0, 1, 1, 1], 1: [0, 0, 1, 0, 0, 1, 0], 2: [1, 0, 1, 1, 1, 0, 1],
	3: [1, 0, 1, 1, 0, 1, 1], 4: [0, 1, 1, 1, 0, 1, 0], 5: [1, 1, 0, 1, 0, 1, 1],
	6: [1, 1, 0, 1, 1, 1, 1], 7: [1, 0, 1, 0, 0, 1, 0], 8: [1, 1, 1, 1, 1, 1, 1],
	9: [1, 1, 1, 1, 0, 1, 1],
};

const LcdDigit = ({ value, size = 20 }: { value: number; size?: number }) => {
	const segs = SEGMENT_MAP[value] ?? SEGMENT_MAP[0];
	const w = size * 0.6;
	const h = size;
	const t = Math.max(2, size * 0.12);
	const g = 1;
	const on = '#ff0000';
	const off = '#300000';
	const hSeg = (x: number, y: number, a: number) => (
		<rect x={x + g} y={y} width={w - 2 * g} height={t} fill={a ? on : off} rx={1} />
	);
	const vSeg = (x: number, y: number, a: number) => (
		<rect x={x} y={y + g} width={t} height={h / 2 - t - g} fill={a ? on : off} rx={1} />
	);
	return (
		<svg width={w + 2} height={h + 2} viewBox={`-1 -1 ${w + 2} ${h + 2}`}>
			{hSeg(0, 0, segs[0])}
			{vSeg(0, t, segs[1])}
			{vSeg(w - t, t, segs[2])}
			{hSeg(0, h / 2 - t / 2, segs[3])}
			{vSeg(0, h / 2 + t / 2 - g, segs[4])}
			{vSeg(w - t, h / 2 + t / 2 - g, segs[5])}
			{hSeg(0, h - t, segs[6])}
		</svg>
	);
};

export const LcdCounter = ({ value, digits = 3, size = 20 }: { value: number; digits?: number; size?: number }) => {
	const str = String(Math.max(0, Math.min(value, 999))).padStart(digits, '0');
	return (
		<div style={{ display: 'flex', gap: 1, background: '#000', padding: '3px 4px', border: '2px inset #808080' }}>
			{str.split('').map((d, i) => (
				<LcdDigit key={i} value={parseInt(d, 10)} size={size} />
			))}
		</div>
	);
};

// ── Smiley Button ───────────────────────────────────────────────────

/** The full face set from the original: game faces + co-sign flow faces. */
export type SmileyState = 'idle' | 'loading' | 'signing' | 'done' | 'error' | 'dead' | 'won';

const FACES: Record<SmileyState, string> = {
	idle: '😊', loading: '😮', signing: '😬', done: '😎', error: '😵', dead: '💀', won: '😎',
};

/**
 * The smiley is the ACTION button (as the original, where it loads the vault
 * share / starts the camera) — never a game reset. The caller supplies what
 * it does right now via `title`.
 */
export const SmileyButton = ({ state, onClick, title }: { state: SmileyState; onClick: () => void; title: string }) => (
	<button
		type="button"
		onClick={onClick}
		title={title}
		aria-label={title}
		style={{
			width: 32, height: 32, fontSize: 18, lineHeight: '32px',
			textAlign: 'center', padding: 0, fontFamily: 'sans-serif',
			border: '2px outset #c0c0c0', background: '#c0c0c0', cursor: 'pointer',
		}}
	>
		{FACES[state]}
	</button>
);

// ── Board ───────────────────────────────────────────────────────────

const CELL_BTN: CSSProperties = {
	border: 'none', borderTop: '3px solid #fff', borderLeft: '3px solid #fff',
	borderRight: '3px solid #808080', borderBottom: '3px solid #808080',
	background: '#c0c0c0', padding: 0, margin: 0, cursor: 'default',
	display: 'flex', alignItems: 'center', justifyContent: 'center',
	boxSizing: 'border-box', fontFamily: SYS_FONT,
	fontSize: Math.max(10, CELL_SIZE * 0.5), fontWeight: 'bold',
};

export interface MinesweeperGridProps {
	grid: MsGrid;
	gameOver: boolean;
	onCellClick: (r: number, c: number) => void;
	onCellRightClick: (r: number, c: number) => void;
	/** The help text hidden behind the cells, one char per grid slot. */
	helpChars: string[];
}

export const MinesweeperGrid = ({ grid, gameOver, onCellClick, onCellRightClick, helpChars }: MinesweeperGridProps) => {
	const rows = grid.length;
	const cols = grid[0]?.length ?? 0;
	if (rows === 0 || cols === 0) return null;
	const gw = cols * CELL_SIZE;
	const gh = rows * CELL_SIZE;
	const tpl = `repeat(${cols}, ${CELL_SIZE}px)`;
	const tplR = `repeat(${rows}, ${CELL_SIZE}px)`;

	return (
		<div
			style={{
				position: 'relative', width: gw, height: gh,
				border: '3px inset #808080', userSelect: 'none', flexShrink: 0,
			}}
		>
			<div
				style={{
					position: 'absolute', inset: 0, padding: '6px 8px', overflow: 'hidden',
					fontSize: 12, lineHeight: `${CELL_SIZE}px`, color: '#222',
					fontFamily: SYS_FONT, wordBreak: 'break-word', whiteSpace: 'pre-wrap',
				}}
			>
				{helpChars.join('')}
			</div>

			{!gameOver ? (
				<div style={{ position: 'relative', zIndex: 1, display: 'grid', gridTemplateColumns: tpl, gridTemplateRows: tplR }}>
					{grid.map((row, r) =>
						row.map((cell, c) => {
							const k = r * cols + c;
							if (cell.revealed) {
								return (
									<div
										key={k}
										style={{
											display: 'flex', alignItems: 'center', justifyContent: 'center',
											borderRight: '1px solid #808080',
											borderBottom: '1px solid #808080',
											boxSizing: 'border-box',
										}}
									>
										{cell.adjacent > 0 && (
											<span
												style={{
													fontWeight: 'bold', fontSize: CELL_SIZE * 0.55,
													fontFamily: SYS_FONT,
													color: NUM_COLOURS[cell.adjacent] ?? '#000',
												}}
											>
												{cell.adjacent}
											</span>
										)}
									</div>
								);
							}
							return (
								<button
									type="button"
									key={k}
									onClick={() => onCellClick(r, c)}
									onContextMenu={(event) => {
										event.preventDefault();
										onCellRightClick(r, c);
									}}
									style={CELL_BTN}
								>
									{cell.flagged ? '🚩' : ''}
								</button>
							);
						}),
					)}
				</div>
			) : (
				<div style={{ position: 'relative', zIndex: 1, display: 'grid', gridTemplateColumns: tpl, gridTemplateRows: tplR }}>
					{grid.map((row, r) =>
						row.map((cell, c) => (
							<div
								key={r * cols + c}
								style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: CELL_SIZE * 0.6 }}
							>
								{cell.mine ? '💣' : ''}
							</div>
						)),
					)}
				</div>
			)}
		</div>
	);
};
