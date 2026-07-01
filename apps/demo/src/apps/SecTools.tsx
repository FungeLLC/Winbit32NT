/**
 * @fileoverview SecTools — the first crypto-adjacent app: BIP-39 phrase hygiene
 * and Shamir secret sharing. Every button runs a command on the bus
 * (`phrase_*`, `shamir_*`) — the very commands an MCP agent calls. One handler,
 * two callers; the GUI is just a caller. All local, keyless and offline.
 */

import { useCallback } from 'react';
import { useIsolatedState, type WindowComponentProps } from '@winbit32/desktop';
import type {
	GeneratedPhrase,
	PhraseCompletion,
	PhraseValidation,
	ShamirCombine,
	ShamirSplit,
} from '@winbit32/sectools-core';

type Tab = 'phrase' | 'shamir';

const WORD_COUNTS = [12, 15, 18, 21, 24] as const;

/** Render a phrase validation as a compact human report. */
const describeValidation = (v: PhraseValidation): string => {
	const lines = [v.valid ? '✓ Valid BIP-39 phrase' : '✗ Not a valid phrase'];
	lines.push(`Words: ${v.wordCount}${v.lengthValid ? '' : ` (expected ${v.expectedLengths?.join(' / ') ?? '12–24'})`}`);
	if (v.invalidWords.length > 0) lines.push(`Unknown word(s): ${v.invalidWords.join(', ')}`);
	return lines.join('\n');
};

export const SecTools = ({ windowId, run }: WindowComponentProps) => {
	const [tab, setTab] = useIsolatedState<Tab>(windowId, 'tab', 'phrase');

	// Phrase tab state.
	const [phrase, setPhrase] = useIsolatedState<string>(windowId, 'phrase', '');
	const [wordCount, setWordCount] = useIsolatedState<number>(windowId, 'wordCount', 12);
	const [phraseOut, setPhraseOut] = useIsolatedState<string>(windowId, 'phraseOut', '');

	// Shamir tab state.
	const [secretHex, setSecretHex] = useIsolatedState<string>(windowId, 'secretHex', '');
	const [shares, setShares] = useIsolatedState<number>(windowId, 'shares', 5);
	const [threshold, setThreshold] = useIsolatedState<number>(windowId, 'threshold', 3);
	const [splitOut, setSplitOut] = useIsolatedState<string>(windowId, 'splitOut', '');
	const [combineIn, setCombineIn] = useIsolatedState<string>(windowId, 'combineIn', '');
	const [combineOut, setCombineOut] = useIsolatedState<string>(windowId, 'combineOut', '');

	const generate = useCallback(async () => {
		const result = await run('phrase_generate', { wordCount });
		if (result.ok) {
			const { phrase: fresh, wordCount: n } = result.value as GeneratedPhrase;
			setPhrase(fresh);
			setPhraseOut(`✓ Generated a fresh ${n}-word phrase.`);
		} else {
			setPhraseOut(`✗ ${result.error.message}`);
		}
	}, [run, wordCount, setPhrase, setPhraseOut]);

	const validate = useCallback(async () => {
		const result = await run('phrase_validate', { phrase });
		setPhraseOut(result.ok ? describeValidation(result.value as PhraseValidation) : `✗ ${result.error.message}`);
	}, [run, phrase, setPhraseOut]);

	const complete = useCallback(async () => {
		const result = await run('phrase_complete', { partialPhrase: phrase });
		if (result.ok) {
			const { candidates, position } = result.value as PhraseCompletion;
			setPhraseOut(`Valid word ${position} — ${candidates.length} option(s):\n${candidates.join(' ')}`);
		} else {
			setPhraseOut(`✗ ${result.error.message}`);
		}
	}, [run, phrase, setPhraseOut]);

	const split = useCallback(async () => {
		const result = await run('shamir_split', { secretHex, shares, threshold });
		if (result.ok) {
			const value = result.value as ShamirSplit;
			const text = value.shares.join('\n');
			setSplitOut(`✓ ${value.shareCount} shares (any ${value.threshold} reconstruct):\n${text}`);
			setCombineIn(text);
		} else {
			setSplitOut(`✗ ${result.error.message}`);
		}
	}, [run, secretHex, shares, threshold, setSplitOut, setCombineIn]);

	const combine = useCallback(async () => {
		const result = await run('shamir_combine', { sharesText: combineIn });
		setCombineOut(result.ok ? (result.value as ShamirCombine).secretHex : `✗ ${result.error.message}`);
	}, [run, combineIn, setCombineOut]);

	return (
		<div className="sectools">
			<div className="sectools__tabs" role="tablist">
				<button
					type="button"
					role="tab"
					aria-selected={tab === 'phrase'}
					className={`button-3d${tab === 'phrase' ? ' is-active' : ''}`}
					onClick={() => setTab('phrase')}
				>
					Phrase
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={tab === 'shamir'}
					className={`button-3d${tab === 'shamir' ? ' is-active' : ''}`}
					onClick={() => setTab('shamir')}
				>
					Shamir
				</button>
			</div>

			{tab === 'phrase' ? (
				<div className="sectools__panel">
					<label className="sectools__label" htmlFor={`${windowId}-phrase`}>
						Seed phrase
					</label>
					<textarea
						id={`${windowId}-phrase`}
						className="sectools__area"
						rows={3}
						value={phrase}
						spellCheck={false}
						onChange={(event) => setPhrase(event.target.value)}
					/>
					<div className="sectools__row">
						<button type="button" className="button-3d" onClick={validate}>
							Validate
						</button>
						<button type="button" className="button-3d" onClick={complete}>
							Find checksum word
						</button>
						<span className="sectools__spacer" />
						<label className="sectools__inline">
							<select
								className="sectools__select"
								value={wordCount}
								onChange={(event) => setWordCount(Number(event.target.value))}
								aria-label="Word count"
							>
								{WORD_COUNTS.map((count) => (
									<option key={count} value={count}>
										{count} words
									</option>
								))}
							</select>
						</label>
						<button type="button" className="button-3d" onClick={generate}>
							Generate
						</button>
					</div>
					<pre className="sectools__out" aria-live="polite">
						{phraseOut}
					</pre>
				</div>
			) : (
				<div className="sectools__panel">
					<label className="sectools__label" htmlFor={`${windowId}-secret`}>
						Secret (hex)
					</label>
					<input
						id={`${windowId}-secret`}
						className="sectools__input"
						value={secretHex}
						spellCheck={false}
						placeholder="deadbeef…"
						onChange={(event) => setSecretHex(event.target.value)}
					/>
					<div className="sectools__row">
						<label className="sectools__inline">
							Shares
							<input
								className="sectools__num"
								type="number"
								min={2}
								max={255}
								value={shares}
								onChange={(event) => setShares(Number(event.target.value))}
							/>
						</label>
						<label className="sectools__inline">
							Threshold
							<input
								className="sectools__num"
								type="number"
								min={2}
								max={255}
								value={threshold}
								onChange={(event) => setThreshold(Number(event.target.value))}
							/>
						</label>
						<button type="button" className="button-3d" onClick={split}>
							Split
						</button>
					</div>
					<pre className="sectools__out" aria-live="polite">
						{splitOut}
					</pre>

					<label className="sectools__label" htmlFor={`${windowId}-shares`}>
						Shares to combine
					</label>
					<textarea
						id={`${windowId}-shares`}
						className="sectools__area"
						rows={3}
						value={combineIn}
						spellCheck={false}
						placeholder="one hex share per line…"
						onChange={(event) => setCombineIn(event.target.value)}
					/>
					<div className="sectools__row">
						<button type="button" className="button-3d" onClick={combine}>
							Combine
						</button>
						<span className="sectools__spacer" />
						<output className="sectools__result">{combineOut}</output>
					</div>
				</div>
			)}
		</div>
	);
};
