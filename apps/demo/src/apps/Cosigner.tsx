/**
 * @fileoverview Cosigner — NT port of the WINBIT32 MPC Cosigner shell.
 *
 * Layout matches the original: Game/Help menu bar, LCD + smiley strip, and a
 * Minesweeper board that fills the window (measured from the game area).
 * Smiley = Load Vault (file picker), never New Game. Session / Parse live in
 * the Game menu. Vault load and ceremony park go through the command bus
 * (`cosign_vault_load`, `cosign_sign_*`) — the same handlers MCP calls.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
	DialogBox,
	MenuBar,
	useIsolatedState,
	type MenuDef,
	type WindowComponentProps,
} from '@winbit32/desktop';
import type { CosignInviteInfo } from '@winbit32/cosign-core';

import {
	boardDimsFor,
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
	type BoardDims,
	type MsGrid,
} from './cosign/minesweeper.js';
import { CELL_SIZE, LcdCounter, MinesweeperGrid, SmileyButton, type SmileyState } from './cosign/Minesweeper.js';
import {
	CosignerVault,
	readVaultFile,
	type VaultLoadResult,
} from './cosign/CosignerVault.js';

/** The manual hiding behind the board (revealed as cells clear). */
const HELP_TEXT =
	'MPC Cosigner — co-sign transactions browser-to-browser. Click the smiley 😊 to load your .wult share. ' +
	'Game → Session mints a WB32COSIGN invitation; Game → Parse classifies one. The relay only ever sees ' +
	'AES-GCM ciphertext. Same commands are agent tools over MCP. Full FROST/DKLS WASM ceremony parks as ' +
	'pending_wasm until wallet-kit is mounted. Clear all safe cells to win. ';

/** Minimum game-area size before we trust a measure (avoids 9×9 fallback race). */
const MIN_AREA_PX = 32;

interface SessionInfo {
	sessionId: string;
	relayUrl: string;
	qrPayload: string;
	deepLink: string;
}

type Surface = 'game' | 'session' | 'parse' | 'vault';

export const Cosigner = ({ windowId, run }: WindowComponentProps) => {
	// Board is NOT persisted — early rAF + useIsolatedState previously froze a
	// 9×9 fallback forever. Stats/surface still use isolated state.
	const [grid, setGrid] = useState<MsGrid | null>(null);
	const [gameOver, setGameOver] = useIsolatedState<boolean>(windowId, 'gameOver', false);
	const [gameWon, setGameWon] = useIsolatedState<boolean>(windowId, 'gameWon', false);
	const [firstClick, setFirstClick] = useIsolatedState<boolean>(windowId, 'firstClick', true);
	const [timer, setTimer] = useIsolatedState<number>(windowId, 'timer', 0);
	const [timerActive, setTimerActive] = useIsolatedState<boolean>(windowId, 'timerActive', false);
	const [surface, setSurface] = useIsolatedState<Surface>(windowId, 'surface', 'game');
	const [session, setSession] = useIsolatedState<SessionInfo | null>(windowId, 'session', null);
	const [inviteText, setInviteText] = useIsolatedState<string>(windowId, 'inviteText', '');
	const [inviteInfo, setInviteInfo] = useIsolatedState<CosignInviteInfo | null>(windowId, 'inviteInfo', null);
	const [status, setStatus] = useIsolatedState<string>(windowId, 'status', '');
	const [vault, setVault] = useIsolatedState<VaultLoadResult | null>(windowId, 'vault', null);
	const [pendingVaultContent, setPendingVaultContent] = useState<string | null>(null);
	const [showAbout, setShowAbout] = useState(false);

	const gameAreaRef = useRef<HTMLDivElement>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const measureGameArea = useCallback((): BoardDims | null => {
		const el = gameAreaRef.current;
		if (!el) return null;
		const w = el.clientWidth - 8;
		const h = el.clientHeight - 8;
		if (w < MIN_AREA_PX || h < MIN_AREA_PX) return null;
		return boardDimsFor(w, h, CELL_SIZE);
	}, []);

	const buildBoard = useCallback(
		(dims: BoardDims) => {
			setGrid(createGrid(dims.rows, dims.cols, dims.mines));
			setGameOver(false);
			setGameWon(false);
			setFirstClick(true);
			setTimer(0);
			setTimerActive(false);
		},
		[setGameOver, setGameWon, setFirstClick, setTimer, setTimerActive],
	);

	// Fill the window once the game area has real dimensions; retry until then.
	// Do not remasure on every resize mid-game (would wipe progress).
	useEffect(() => {
		if (surface !== 'game' || grid) return undefined;
		let cancelled = false;
		let raf = 0;
		const attempt = () => {
			if (cancelled) return;
			const dims = measureGameArea();
			if (!dims) {
				raf = requestAnimationFrame(attempt);
				return;
			}
			setGrid(createGrid(dims.rows, dims.cols, dims.mines));
		};
		raf = requestAnimationFrame(attempt);
		return () => {
			cancelled = true;
			cancelAnimationFrame(raf);
		};
	}, [surface, grid, measureGameArea]);

	useEffect(() => {
		if (!timerActive || gameOver || gameWon) return undefined;
		const id = setInterval(() => setTimer((t) => Math.min(999, t + 1)), 1_000);
		return () => clearInterval(id);
	}, [timerActive, gameOver, gameWon, setTimer]);

	const helpChars = useMemo(() => {
		if (!grid) return [];
		const total = grid.length * (grid[0]?.length ?? 0);
		const chars: string[] = [];
		for (let i = 0; i < total; i++) chars.push(HELP_TEXT[i % HELP_TEXT.length] ?? ' ');
		return chars;
	}, [grid]);

	/** Game → New: remeasure synchronously (as the original). */
	const newGame = useCallback(() => {
		setSurface('game');
		setStatus('');
		const dims =
			measureGameArea() ?? {
				rows: FALLBACK_ROWS,
				cols: FALLBACK_COLS,
				mines: minesFor(FALLBACK_ROWS, FALLBACK_COLS),
			};
		buildBoard(dims);
	}, [setSurface, setStatus, measureGameArea, buildBoard]);

	const handleCellClick = useCallback(
		(r: number, c: number) => {
			if (gameOver || gameWon || !grid) return;
			const next = deepCloneGrid(grid);
			if (next[r]![c]!.flagged) return;
			if (firstClick) {
				setFirstClick(false);
				setTimerActive(true);
				relocateFirstClickMine(next, r, c);
			}
			if (next[r]![c]!.mine) {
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
		[grid, gameOver, gameWon, firstClick, setGameOver, setGameWon, setFirstClick, setTimerActive],
	);

	const handleCellRightClick = useCallback(
		(r: number, c: number) => {
			if (gameOver || gameWon || !grid) return;
			const next = deepCloneGrid(grid);
			if (next[r]![c]!.revealed) return;
			next[r]![c]!.flagged = !next[r]![c]!.flagged;
			setGrid(next);
		},
		[grid, gameOver, gameWon],
	);

	const openSession = useCallback(async () => {
		setSurface('session');
		setStatus('Creating session…');
		const result = await run('cosign_session_create', {});
		if (result.ok) {
			setSession(result.value as SessionInfo);
			setStatus('');
		} else {
			setSession(null);
			setStatus(`✗ ${result.error.message}`);
		}
	}, [run, setSurface, setSession, setStatus]);

	const openParse = useCallback(() => {
		setStatus('');
		setSurface('parse');
	}, [setStatus, setSurface]);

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

	const openVaultPicker = useCallback(() => {
		setSurface('vault');
		setStatus('');
		fileInputRef.current?.click();
	}, [setSurface, setStatus]);

	const loadVaultContent = useCallback(
		async (content: string, password?: string) => {
			setStatus('Loading vault…');
			const result = await run('cosign_vault_load', { content, password });
			if (result.ok) {
				setVault(result.value as VaultLoadResult);
				setPendingVaultContent(null);
				setStatus('Vault share loaded.');
				return;
			}
			const msg = result.error.message;
			if (msg.includes('password-protected') || msg.includes('Incorrect password')) {
				setPendingVaultContent(content);
				setStatus(`✗ ${msg}`);
				return;
			}
			setStatus(`✗ ${msg}`);
		},
		[run, setVault, setStatus],
	);

	const handleFileSelect = useCallback(
		async (event: ChangeEvent<HTMLInputElement>) => {
			const file = event.target.files?.[0];
			event.target.value = '';
			if (!file) return;
			setSurface('vault');
			try {
				const content = await readVaultFile(file);
				await loadVaultContent(content);
			} catch (err) {
				setStatus(`✗ ${err instanceof Error ? err.message : String(err)}`);
			}
		},
		[loadVaultContent, setSurface, setStatus],
	);

	/** Smiley = load vault (OG), never new game. From vault/done → back to board. */
	const handleSmileyClick = useCallback(() => {
		if (surface === 'vault' && vault) {
			setSurface('game');
			setStatus('');
			return;
		}
		openVaultPicker();
	}, [surface, vault, setSurface, setStatus, openVaultPicker]);

	const startSign = useCallback(async () => {
		if (!vault) {
			setStatus('✗ Load a vault share first.');
			return;
		}
		const invite = inviteInfo?.kind === 'wb32cosign' ? inviteInfo.payload : session?.qrPayload;
		if (!invite) {
			setStatus('✗ Parse a WB32COSIGN invite or create a Session first.');
			return;
		}
		setStatus('Starting ceremony…');
		const result = await run('cosign_sign_start', { vaultId: vault.vaultId, invitePayload: invite });
		if (result.ok) {
			const rec = result.value as { ceremonyId: string; status: string; message: string };
			setStatus(`${rec.status}: ${rec.message} (${rec.ceremonyId})`);
		} else {
			setStatus(`✗ ${result.error.message}`);
		}
	}, [vault, inviteInfo, session, run, setStatus]);

	const copy = useCallback((text: string) => {
		void navigator.clipboard?.writeText(text);
	}, []);

	const menu: MenuDef[] = useMemo(
		() => [
			{
				label: 'Game',
				items: [
					{ label: 'New', onSelect: newGame },
					{ label: 'Load Vault…', onSelect: openVaultPicker },
					{ separator: true },
					{ label: 'Session…', onSelect: () => void openSession() },
					{ label: 'Parse Invitation…', onSelect: openParse },
				],
			},
			{
				label: 'Help',
				items: [{ label: 'About Cosigner…', onSelect: () => setShowAbout(true) }],
			},
		],
		[newGame, openVaultPicker, openSession, openParse],
	);

	const smiley: SmileyState =
		surface === 'vault'
			? status.startsWith('✗')
				? 'error'
				: vault
					? 'done'
					: 'loading'
			: surface !== 'game'
				? status.startsWith('✗')
					? 'error'
					: (surface === 'session' && session) || (surface === 'parse' && inviteInfo)
						? 'done'
						: 'loading'
				: gameOver
					? 'dead'
					: gameWon
						? 'won'
						: 'idle';

	const lcdLeft =
		surface === 'game' ? (grid ? Math.max(0, countMines(grid) - countFlags(grid)) : 0) : vault ? 1 : 0;
	const lcdRight = surface === 'game' ? timer : session || inviteInfo ? 1 : 0;

	return (
		<div className="cosign">
			<MenuBar menu={menu} />

			<input
				ref={fileInputRef}
				type="file"
				accept=".vult,.wult,.bak,.json"
				style={{ display: 'none' }}
				onChange={(event) => void handleFileSelect(event)}
			/>

			<div className="cosign__lcdbar">
				<LcdCounter value={lcdLeft} />
				<SmileyButton state={smiley} onClick={handleSmileyClick} title="Load vault share (.vult)" />
				<LcdCounter value={lcdRight} />
			</div>

			<div className={`cosign__game${surface !== 'game' ? ' is-cosign' : ''}`} ref={gameAreaRef}>
				{surface === 'game' ? (
					<>
						{grid ? (
							<MinesweeperGrid
								grid={grid}
								gameOver={gameOver}
								onCellClick={handleCellClick}
								onCellRightClick={handleCellRightClick}
								helpChars={helpChars}
							/>
						) : null}
						{gameWon ? <div className="cosign__won">🎉 All safe cells cleared!</div> : null}
					</>
				) : null}

				{surface === 'vault' ? (
					<>
						<CosignerVault
							windowId={windowId}
							vault={vault}
							status={status}
							pendingContent={pendingVaultContent}
							onUnlock={(password) => {
								if (pendingVaultContent) void loadVaultContent(pendingVaultContent, password);
							}}
							onBack={() => {
								setSurface('game');
								setStatus('');
							}}
						/>
						{vault ? (
							<div className="cosign__row" style={{ padding: '0 6px 6px' }}>
								<button type="button" className="button-3d" onClick={() => void startSign()}>
									Start ceremony…
								</button>
							</div>
						) : null}
					</>
				) : null}

				{surface === 'session' ? (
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
									{vault ? (
										<button type="button" className="button-3d" onClick={() => void startSign()}>
											Start ceremony…
										</button>
									) : null}
								</div>
							</>
						) : null}
						<div className="cosign__status" aria-live="polite">
							{status}
						</div>
					</div>
				) : null}

				{surface === 'parse' ? (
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
							{vault && inviteInfo?.kind === 'wb32cosign' ? (
								<button type="button" className="button-3d" onClick={() => void startSign()}>
									Start ceremony…
								</button>
							) : null}
						</div>
						{inviteInfo ? (
							<pre className="cosign__out">
								{[
									`kind:    ${inviteInfo.kind}`,
									inviteInfo.sessionId ? `session: ${inviteInfo.sessionId}` : null,
									inviteInfo.relayUrl !== undefined
										? `relay:   ${inviteInfo.relayUrl || '(local only)'}`
										: null,
									inviteInfo.hasEncKey !== undefined
										? `enc key: ${inviteInfo.hasEncKey ? 'present' : 'missing'}`
										: null,
									`payload: ${inviteInfo.payload}`,
								]
									.filter((line) => line !== null)
									.join('\n')}
							</pre>
						) : null}
						<div className="cosign__status" aria-live="polite">
							{status}
						</div>
					</div>
				) : null}
			</div>

			{showAbout ? (
				<DialogBox
					title="About Cosigner"
					icon="🔏"
					buttons={[{ label: 'OK', onClick: () => setShowAbout(false) }]}
					onConfirm={() => setShowAbout(false)}
					onClose={() => setShowAbout(false)}
				>
					<div className="message">
						<p>
							<strong>Cosigner NT</strong> — WB32COSIGN session plane + `.wult` vault load. Full FROST/DKLS
							WASM ceremony parks as <code>pending_wasm</code> until wallet-kit is mounted.
						</p>
					</div>
				</DialogBox>
			) : null}
		</div>
	);
};
