/**
 * @fileoverview Phrase Hunter — recover a BIP-39 phrase missing ONE word.
 * A port of the original WINBIT32 Hunter's (only working) missing-word mode,
 * rebuilt as a thin caller of the `phrase_hunt_missing` command on the bus —
 * the same handler an MCP agent calls. Local, keyless, offline.
 *
 * The core search is pure and fast (fast-path checksum in
 * @winbit32/sectools-core), so unlike the original there is no batching or
 * progress bar: hunting every position of a 23-word stem is one synchronous
 * call. State is per-window (useIsolatedState) so two Hunters don't collide.
 */

import { useCallback } from 'react';
import { useIsolatedState, type WindowComponentProps } from '@winbit32/desktop';
import type { HuntCandidate, MissingWordHunt } from '@winbit32/sectools-core';

/** Position selector value for "try every insertion point". */
const ANY = 'any';

export const PhraseHunter = ({ windowId, run }: WindowComponentProps) => {
	const [partial, setPartial] = useIsolatedState<string>(windowId, 'partial', '');
	const [position, setPosition] = useIsolatedState<string>(windowId, 'position', ANY);
	const [status, setStatus] = useIsolatedState<string>(windowId, 'status', '');
	const [candidates, setCandidates] = useIsolatedState<HuntCandidate[]>(windowId, 'candidates', []);
	const [busy, setBusy] = useIsolatedState<boolean>(windowId, 'busy', false);

	// A phrase one word short (11/14/17/20/23) has 12/15/… slots to try.
	const wordCount = partial.trim() === '' ? 0 : partial.trim().split(/\s+/).length;
	const slots = wordCount + 1;

	const hunt = useCallback(async () => {
		setBusy(true);
		setStatus('Hunting…');
		setCandidates([]);
		const args = position === ANY ? { partialPhrase: partial } : { partialPhrase: partial, position: Number(position) };
		const result = await run('phrase_hunt_missing', args);
		if (result.ok) {
			const { candidates: found, tried } = result.value as MissingWordHunt;
			setCandidates(found);
			setStatus(
				found.length === 0
					? `No valid phrase found (${tried.toLocaleString()} tried).`
					: `Found ${found.length} valid phrase${found.length === 1 ? '' : 's'} (${tried.toLocaleString()} tried).`,
			);
		} else {
			setStatus(`✗ ${result.error.message}`);
		}
		setBusy(false);
	}, [run, partial, position, setBusy, setStatus, setCandidates]);

	const clear = useCallback(() => {
		setPartial('');
		setPosition(ANY);
		setStatus('');
		setCandidates([]);
	}, [setPartial, setPosition, setStatus, setCandidates]);

	const copy = useCallback((phrase: string) => {
		void navigator.clipboard?.writeText(phrase);
	}, []);

	return (
		<div className="sectools phunter">
			<div className="sectools__panel">
				<label className="sectools__label" htmlFor={`${windowId}-partial`}>
					Phrase missing one word
				</label>
				<textarea
					id={`${windowId}-partial`}
					className="sectools__area"
					rows={3}
					value={partial}
					spellCheck={false}
					placeholder="paste the words you have; leave the gap out…"
					onChange={(event) => setPartial(event.target.value)}
				/>
				<div className="sectools__row">
					<label className="sectools__inline">
						Missing position
						<select
							className="sectools__select"
							value={position}
							onChange={(event) => setPosition(event.target.value)}
							aria-label="Missing word position"
						>
							<option value={ANY}>Any</option>
							{Array.from({ length: slots }, (_, index) => index + 1).map((slot) => (
								<option key={slot} value={slot}>
									{slot}
								</option>
							))}
						</select>
					</label>
					<span className="sectools__spacer" />
					<span className="phunter__count">{wordCount} words</span>
					<button type="button" className="button-3d" onClick={hunt} disabled={busy || wordCount === 0}>
						Hunt
					</button>
					<button type="button" className="button-3d" onClick={clear} disabled={busy}>
						Clear
					</button>
				</div>
				<pre className="sectools__out" aria-live="polite">
					{status}
				</pre>
				{candidates.length > 0 ? (
					<ul className="phunter__results">
						{candidates.map((candidate) => (
							<li key={candidate.phrase} className="phunter__row">
								<code className="phunter__phrase">{candidate.phrase}</code>
								<span className="phunter__meta">
									#{candidate.position} {candidate.word}
								</span>
								<button
									type="button"
									className="button-3d phunter__copy"
									onClick={() => copy(candidate.phrase)}
									aria-label={`Copy phrase completed with ${candidate.word}`}
								>
									Copy
								</button>
							</li>
						))}
					</ul>
				) : null}
			</div>
		</div>
	);
};
