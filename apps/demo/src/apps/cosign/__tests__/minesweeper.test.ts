/**
 * Coverage for the Minesweeper board logic (the Cosigner idle screen) —
 * grid construction invariants, the flood reveal, the win condition and the
 * first-click mercy relocation, all ported behaviours from the original.
 */

import { describe, expect, it } from 'vitest';

import {
	boardDimsFor,
	checkWin,
	countFlags,
	countMines,
	createGrid,
	deepCloneGrid,
	minesFor,
	relocateFirstClickMine,
	revealCell,
	type MsGrid,
} from '../minesweeper.js';

/** Build a deterministic grid from a mine map ('*' = mine). */
const gridFrom = (rows: string[]): MsGrid => {
	const grid = createGrid(rows.length, rows[0].length, 0);
	rows.forEach((row, r) => {
		row.split('').forEach((ch, c) => {
			grid[r][c].mine = ch === '*';
		});
	});
	// Recount by rebuilding adjacents through the public API: relocate is the
	// only exported recount path, so compute manually here instead.
	for (let r = 0; r < grid.length; r++) {
		for (let c = 0; c < grid[0].length; c++) {
			if (grid[r][c].mine) continue;
			let count = 0;
			for (let dr = -1; dr <= 1; dr++) {
				for (let dc = -1; dc <= 1; dc++) {
					const nr = r + dr;
					const nc = c + dc;
					if (grid[nr]?.[nc]?.mine) count++;
				}
			}
			grid[r][c].adjacent = count;
		}
	}
	return grid;
};

describe('createGrid', () => {
	it('places exactly the requested number of mines with correct adjacents', () => {
		const grid = createGrid(9, 9, 10);
		expect(countMines(grid)).toBe(10);
		for (let r = 0; r < 9; r++) {
			for (let c = 0; c < 9; c++) {
				const cell = grid[r][c];
				expect(cell.revealed).toBe(false);
				expect(cell.flagged).toBe(false);
				if (cell.mine) continue;
				let expected = 0;
				for (let dr = -1; dr <= 1; dr++) {
					for (let dc = -1; dc <= 1; dc++) {
						if (grid[r + dr]?.[c + dc]?.mine) expected++;
					}
				}
				expect(cell.adjacent).toBe(expected);
			}
		}
	});

	it('rejects impossible boards', () => {
		expect(() => createGrid(0, 5, 0)).toThrow(/Invalid board/);
		expect(() => createGrid(3, 3, 9)).toThrow(/Invalid mine count/);
		expect(() => createGrid(3, 3, -1)).toThrow(/Invalid mine count/);
	});

	it('minesFor applies the standard density', () => {
		expect(minesFor(9, 9)).toBe(10); // round(81 * 0.12)
	});
});

describe('boardDimsFor (the board fills the window)', () => {
	it('floor-divides the game area by the cell size', () => {
		// The original 400×520 Cosigner window: game area ≈ 376×406 inner.
		expect(boardDimsFor(376, 406, 24)).toEqual({ rows: 16, cols: 15, mines: 29 });
	});

	it('clamps to the original minimums for tiny areas', () => {
		expect(boardDimsFor(10, 10, 24)).toEqual({ rows: 6, cols: 8, mines: 6 });
		// mines floor: max(5, round(rows*cols*0.12))
		expect(boardDimsFor(0, 0, 24).mines).toBeGreaterThanOrEqual(5);
	});
});

describe('revealCell / checkWin', () => {
	it('flood-reveals zero-adjacent regions and stops at numbered cells', () => {
		// Single mine in the corner: clicking the far corner floods almost all.
		const grid = gridFrom(['*....', '.....', '.....']);
		revealCell(grid, 2, 4);
		expect(grid[2][4].revealed).toBe(true);
		expect(grid[1][1].revealed).toBe(true); // numbered boundary reached
		expect(grid[0][0].revealed).toBe(false); // the mine stays hidden
		expect(checkWin(grid)).toBe(true); // every safe cell revealed
	});

	it('does not reveal flagged cells', () => {
		const grid = gridFrom(['*.', '..']);
		grid[1][1].flagged = true;
		revealCell(grid, 1, 1);
		expect(grid[1][1].revealed).toBe(false);
	});

	it('checkWin is false while any safe cell stays hidden', () => {
		const grid = gridFrom(['*.', '..']);
		expect(checkWin(grid)).toBe(false);
		revealCell(grid, 0, 1);
		revealCell(grid, 1, 0);
		revealCell(grid, 1, 1);
		expect(checkWin(grid)).toBe(true);
	});
});

describe('relocateFirstClickMine', () => {
	it('moves a first-click mine to the first free cell and recounts', () => {
		const grid = gridFrom(['*.', '..']);
		relocateFirstClickMine(grid, 0, 0);
		expect(grid[0][0].mine).toBe(false);
		expect(countMines(grid)).toBe(1);
		expect(grid[0][1].mine).toBe(true); // first free cell, row-major
		// Adjacents recounted around the new position.
		expect(grid[0][0].adjacent).toBe(1);
		expect(grid[1][1].adjacent).toBe(1);
	});

	it('is a no-op on a safe cell', () => {
		const grid = gridFrom(['*.', '..']);
		const before = deepCloneGrid(grid);
		relocateFirstClickMine(grid, 1, 1);
		expect(grid).toEqual(before);
	});
});

describe('counters', () => {
	it('countFlags and countMines report board totals', () => {
		const grid = gridFrom(['*.', '.*']);
		expect(countMines(grid)).toBe(2);
		expect(countFlags(grid)).toBe(0);
		grid[0][1].flagged = true;
		expect(countFlags(grid)).toBe(1);
	});
});
