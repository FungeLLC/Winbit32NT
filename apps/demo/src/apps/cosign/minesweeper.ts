/**
 * @fileoverview Minesweeper board logic — the Cosigner's idle-screen game,
 * ported from the original WINBIT32 `cosigner/Minesweeper.jsx` with the pure
 * logic split from the rendering so it is unit-testable. Same rules as the
 * original: flood reveal on zero-adjacent cells, win = every safe cell
 * revealed, and the classic first-click mercy (a mine under the first click
 * is relocated to the first free cell).
 */

/** One board cell. */
export interface MsCell {
	mine: boolean;
	adjacent: number;
	revealed: boolean;
	flagged: boolean;
}

export type MsGrid = MsCell[][];

/** Board defaults, matching the original's fallback + density constants. */
export const FALLBACK_ROWS = 9;
export const FALLBACK_COLS = 9;
export const MINE_DENSITY = 0.12;

/** Mines for an R×C board at the standard density. */
export const minesFor = (rows: number, cols: number): number =>
	Math.max(1, Math.round(rows * cols * MINE_DENSITY));

/** A measured board: how many rows/cols/mines fit the game area. */
export interface BoardDims {
	rows: number;
	cols: number;
	mines: number;
}

/**
 * Size a board to fill the available game area (the original's
 * `measureGameArea`): floor-divide by the cell size with the original's
 * minimums (8 columns, 6 rows, 5 mines at 12% density).
 */
export const boardDimsFor = (innerWidth: number, innerHeight: number, cellSize: number): BoardDims => {
	const cols = Math.max(8, Math.floor(innerWidth / cellSize));
	const rows = Math.max(6, Math.floor(innerHeight / cellSize));
	return { rows, cols, mines: Math.max(5, Math.round(rows * cols * MINE_DENSITY)) };
};

/** Recount every safe cell's adjacent-mine number in place. */
const recountAdjacents = (grid: MsGrid): void => {
	const rows = grid.length;
	const cols = grid[0].length;
	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < cols; c++) {
			if (grid[r][c].mine) continue;
			let count = 0;
			for (let dr = -1; dr <= 1; dr++) {
				for (let dc = -1; dc <= 1; dc++) {
					const nr = r + dr;
					const nc = c + dc;
					if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && grid[nr][nc].mine) count++;
				}
			}
			grid[r][c].adjacent = count;
		}
	}
};

/** Build a fresh grid with `mineCount` mines placed uniformly at random. */
export const createGrid = (rows: number, cols: number, mineCount: number): MsGrid => {
	if (rows < 1 || cols < 1) throw new Error(`Invalid board ${rows}×${cols}`);
	if (mineCount < 0 || mineCount >= rows * cols) {
		throw new Error(`Invalid mine count ${mineCount} for ${rows}×${cols}`);
	}
	const grid: MsGrid = Array.from({ length: rows }, () =>
		Array.from({ length: cols }, () => ({ mine: false, adjacent: 0, revealed: false, flagged: false })),
	);
	let placed = 0;
	while (placed < mineCount) {
		const r = Math.floor(Math.random() * rows);
		const c = Math.floor(Math.random() * cols);
		if (!grid[r][c].mine) {
			grid[r][c].mine = true;
			placed++;
		}
	}
	recountAdjacents(grid);
	return grid;
};

export const deepCloneGrid = (grid: MsGrid): MsGrid =>
	grid.map((row) => row.map((cell) => ({ ...cell })));

/**
 * Reveal (r,c) in place; zero-adjacent safe cells flood-reveal their
 * neighbours, exactly as the original recursive implementation.
 */
export const revealCell = (grid: MsGrid, r: number, c: number): void => {
	const rows = grid.length;
	const cols = grid[0].length;
	if (r < 0 || r >= rows || c < 0 || c >= cols) return;
	const cell = grid[r][c];
	if (cell.revealed || cell.flagged) return;
	cell.revealed = true;
	if (cell.adjacent === 0 && !cell.mine) {
		for (let dr = -1; dr <= 1; dr++) {
			for (let dc = -1; dc <= 1; dc++) {
				if (dr || dc) revealCell(grid, r + dr, c + dc);
			}
		}
	}
};

/** Win = every non-mine cell revealed. */
export const checkWin = (grid: MsGrid): boolean => {
	for (const row of grid) {
		for (const cell of row) {
			if (!cell.mine && !cell.revealed) return false;
		}
	}
	return true;
};

/**
 * First-click mercy (in place): if (r,c) hides a mine, move that mine to the
 * first free cell (row-major scan, as the original) and recount adjacents.
 */
export const relocateFirstClickMine = (grid: MsGrid, r: number, c: number): void => {
	if (!grid[r][c].mine) return;
	grid[r][c].mine = false;
	let placed = false;
	const rows = grid.length;
	const cols = grid[0].length;
	for (let nr = 0; nr < rows && !placed; nr++) {
		for (let nc = 0; nc < cols && !placed; nc++) {
			if (!grid[nr][nc].mine && !(nr === r && nc === c)) {
				grid[nr][nc].mine = true;
				placed = true;
			}
		}
	}
	recountAdjacents(grid);
};

/** Count currently flagged cells (drives the mines-left LCD). */
export const countFlags = (grid: MsGrid): number => {
	let flags = 0;
	for (const row of grid) {
		for (const cell of row) {
			if (cell.flagged) flags++;
		}
	}
	return flags;
};

/** Count mines on the board (the LCD shows mines − flags). */
export const countMines = (grid: MsGrid): number => {
	let mines = 0;
	for (const row of grid) {
		for (const cell of row) {
			if (cell.mine) mines++;
		}
	}
	return mines;
};
