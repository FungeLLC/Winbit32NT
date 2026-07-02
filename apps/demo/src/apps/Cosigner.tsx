/**
 * @fileoverview Cosigner — phase 1 of the NT port of the WINBIT32 MPC
 * Cosigner. The famous Minesweeper disguise idles in the window (help text
 * hides behind the cells, exactly as the original); the working surface is
 * the WB32COSIGN session plane driven entirely through the command bus:
 * `cosign_session_create` mints an invitation (QR payload + deep link) and
 * `cosign_invite_parse` classifies one. The same two commands are what an
 * MCP agent calls headlessly. MPC signing rounds (DKLS/Schnorr/FROST WASM)
 * and vault shares arrive in a later phase.
 */

import { useCallback, useEffect } from 'react';
import { useIsolatedState, type WindowComponentProps } from '@winbit32/desktop';
import type { CosignInviteInfo } from '@winbit32/cosign-core';

import {
	checkWin,
	countFlags,
	countMines,
	createGrid,
	deepCloneGrid,
	FALLBACK_COLS,
	FALLBACK_ROWS,
	minesFor,
	relocateFirstClickMine,
	revealCell,
	type MsGrid,
} from './cosign/minesweeper.js';
import { LcdCounter, MinesweeperGrid, SmileyButton, type SmileyState } from './cosign/Minesweeper.js';

/** The manual hiding behind the board (revealed as cells clear). */
const HELP_TEXT =
	'MPC Cosigner — co-sign transactions browser-to-browser. This NT build speaks the WB32COSIGN session plane: ' +
	'mint an invitation (QR payload + deep link) with Session, or paste one into Parse — the relay only ever sees ' +
	'AES-GCM ciphertext. The same two commands are agent tools over MCP. MPC signing rounds (DKLS / Schnorr / FROST) ' +
	'arrive with the vault phase. Clear all safe cells to win. ';

const HELP_CHARS = HELP_TEXT.split('');

/** What `cosign_session_create` hands back. */
interface SessionInfo {
	sessionId: string;
	relayUrl: string;
	qrPayload: string;
	deepLink: string;
}

type PanelMode = 'game' | 'session' | 'parse';

const newBoard = (): MsGrid =>
	createGrid(FALLBACK_ROWS, FALLBACK_COLS, minesFor(FALLBACK_ROWS, FALLBACK_COLS));

export const Cosigner = ({ windowId, run }: WindowComponentProps) => {
	const [grid, setGrid] = useIsolatedState<MsGrid | null>(windowId, 'grid', null);
	const [gameOver, setGameOver] = useIsolatedState<boolean>(windowId, 'gameOver', false);
	const [gameWon, setGameWon] = useIsolatedState<boolean>(windowId, 'gameWon', false);
	const [firstClick, setFirstClick] = useIsolatedState<boolean>(windowId, 'firstClick', true);
	const [timer, setTimer] = useIsolatedState<number>(windowId, 'timer', 0);
	const [timerActive, setTimerActive] = useIsolatedState<boolean>(windowId, 'timerActive', false);
	const [mode, setMode] = useIsolatedState<PanelMode>(windowId, 'mode', 'game');
	const [session, setSession] = useIsolatedState<SessionInfo | null>(windowId, 'session', null);
	const [inviteText, setInviteText] = useIsolatedState<string>(windowId, 'inviteText', '');
	const [inviteInfo, setInviteInfo] = useIsolatedState<CosignInviteInfo | null>(windowId, 'inviteInfo', null);
	const [status, setStatus] = useIsolatedState<string>(windowId, 'status', '');

	// Lazy board creation (state may already hold a board from a reopen).
	useEffect(() => {
		if (!grid) setGrid(newBoard());
	}, [grid, setGrid]);

	// The classic ticking timer: runs while a game is live, capped at 999.
	useEffect(() => {
		if (!timerActive || gameOver || gameWon) return undefined;
		const id = setInterval(() => setTimer((t) => Math.min(999, t + 1)), 1_000);
		return () => clearInterval(id);
	}, [timerActive, gameOver, gameWon, setTimer]);

	const newGame = useCallback(() => {
		setGrid(newBoard());
		setGameOver(false);
		setGameWon(false);
		setFirstClick(true);
		setTimer(0);
		setTimerActive(false);
	}, [setGrid, setGameOver, setGameWon, setFirstClick, setTimer, setTimerActive]);

	const handleCellClick = useCallback(
		(r: number, c: number) => {
			if (gameOver || gameWon || !grid) return;
			const next = deepCloneGrid(grid);
			if (next[r][c].flagged) return;
			if (firstClick) {
				setFirstClick(false);
				setTimerActive(true);
				relocateFirstClickMine(next, r, c);
			}
			if (next[r][c].mine) {
				setGrid(next);
				setGameOver(true);
				setTimerActive(false);
				return;
			}
			revealCell(next, r, c);
			setGrid(next);
			if (checkWin(next)) {
				setGameWon(true);
				setTimerActive(false);
			}
		},
		[grid, gameOver, gameWon, firstClick, setGrid, setGameOver, setGameWon, setFirstClick, setTimerActive],
	);

	const handleCellRightClick = useCallback(
		(r: number, c: number) => {
			if (gameOver || gameWon || !grid) return;
			const next = deepCloneGrid(grid);
			if (next[r][c].revealed) return;
			next[r][c].flagged = !next[r][c].flagged;
			setGrid(next);
		},
		[grid, gameOver, gameWon, setGrid],
	);

	const openSession = useCallback(async () => {
		setMode('session');
		setStatus('Creating session…');
		const result = await run('cosign_session_create', {});
		if (result.ok) {
			setSession(result.value as SessionInfo);
			setStatus('');
		} else {
			setSession(null);
			setStatus(`✗ ${result.error.message}`);
		}
	}, [run, setMode, setSession, setStatus]);

	const parseInvite = useCallback(async () => {
		setStatus('');
		setInviteInfo(null);
		const result = await run('cosign_invite_parse', { payload: inviteText });
		if (result.ok) {
			setInviteInfo(result.value as CosignInviteInfo);
		} else {
			setStatus(`✗ ${result.error.message}`);
		}
	}, [run, inviteText, setInviteInfo, setStatus]);

	const copy = useCallback((text: string) => {
		void navigator.clipboard?.writeText(text);
	}, []);

	const smiley: SmileyState = gameOver ? 'dead' : gameWon ? 'won' : 'idle';
	const minesLeft = grid ? Math.max(0, countMines(grid) - countFlags(grid)) : 0;

	return (
		<div className="cosign">
			<div className="cosign__lcdbar">
				<LcdCounter value={minesLeft} />
				<SmileyButton state={smiley} onClick={newGame} />
				<LcdCounter value={timer} />
			</div>

			<div className="cosign__toolbar">
				<button
					type="button"
					className={`button-3d${mode === 'session' ? ' is-active' : ''}`}
					onClick={() => void openSession()}
				>
					Session…
				</button>
				<button
					type="button"
					className={`button-3d${mode === 'parse' ? ' is-active' : ''}`}
					onClick={() => setMode('parse')}
				>
					Parse…
				</button>
				{mode !== 'game' ? (
					<button type="button" className="button-3d" onClick={() => setMode('game')}>
						Board
					</button>
				) : null}
			</div>

			{mode === 'game' ? (
				<div className="cosign__board">
					{grid ? (
						<MinesweeperGrid
							grid={grid}
							gameOver={gameOver}
							onCellClick={handleCellClick}
							onCellRightClick={handleCellRightClick}
							helpChars={HELP_CHARS}
						/>
					) : null}
					{gameWon ? <div className="cosign__won">🎉 All safe cells cleared!</div> : null}
				</div>
			) : null}

			{mode === 'session' ? (
				<div className="cosign__panel">
					<div className="cosign__label">Co-signing session invitation</div>
					{session ? (
						<>
							<div className="cosign__field">
								<span className="cosign__key">Session</span>
								<code className="cosign__value">{session.sessionId}</code>
							</div>
							<div className="cosign__field">
								<span className="cosign__key">Relay</span>
								<code className="cosign__value">{session.relayUrl || '(local only)'}</code>
							</div>
							<div className="cosign__field">
								<span className="cosign__key">Invitation</span>
								<button type="button" className="button-3d" onClick={() => copy(session.qrPayload)}>
									Copy
								</button>
							</div>
							<pre className="cosign__out">{session.qrPayload}</pre>
							<div className="cosign__field">
								<span className="cosign__key">Deep link</span>
								<button type="button" className="button-3d" onClick={() => copy(session.deepLink)}>
									Copy
								</button>
							</div>
							<pre className="cosign__out">{session.deepLink}</pre>
							<div className="cosign__row">
								<button type="button" className="button-3d" onClick={() => void openSession()}>
									New session
								</button>
								<span className="cosign__hint">
									Share with the co-signing device; the relay only sees ciphertext.
								</span>
							</div>
						</>
					) : null}
					<div className="cosign__status" aria-live="polite">{status}</div>
				</div>
			) : null}

			{mode === 'parse' ? (
				<div className="cosign__panel">
					<label className="cosign__label" htmlFor={`${windowId}-invite`}>
						Paste an invitation (QR text, file body or deep link)
					</label>
					<textarea
						id={`${windowId}-invite`}
						className="cosign__area"
						rows={4}
						spellCheck={false}
						placeholder="WB32COSIGN:1:… / vultisig://… / https://…#WB32COSIGN:…"
						value={inviteText}
						onChange={(event) => setInviteText(event.target.value)}
					/>
					<div className="cosign__row">
						<button
							type="button"
							className="button-3d"
							onClick={() => void parseInvite()}
							disabled={inviteText.trim() === ''}
						>
							Parse
						</button>
					</div>
					{inviteInfo ? (
						<pre className="cosign__out">
							{[
								`kind:    ${inviteInfo.kind}`,
								inviteInfo.sessionId ? `session: ${inviteInfo.sessionId}` : null,
								inviteInfo.relayUrl !== undefined ? `relay:   ${inviteInfo.relayUrl || '(local only)'}` : null,
								inviteInfo.hasEncKey !== undefined ? `enc key: ${inviteInfo.hasEncKey ? 'present' : 'missing'}` : null,
								`payload: ${inviteInfo.payload}`,
							]
								.filter((line) => line !== null)
								.join('\n')}
						</pre>
					) : null}
					<div className="cosign__status" aria-live="polite">{status}</div>
				</div>
			) : null}
		</div>
	);
};
