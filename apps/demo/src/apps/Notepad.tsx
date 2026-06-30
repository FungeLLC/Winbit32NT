/**
 * @fileoverview Notepad — a text editor whose document persists per-window via
 * isolated state (survives minimise/restore). Its menu drives commands on the
 * bus: "Word count" runs `notepad_stats`, and "Insert date/time" runs the
 * Clock app's `clock_now` — one command surface, shared across apps.
 */

import { useState } from 'react';
import { MenuBar, useIsolatedState, type MenuDef, type WindowComponentProps } from '@winbit32/desktop';

interface NotepadStats {
	characters: number;
	words: number;
	lines: number;
}

interface ClockReading {
	date: string;
	time: string;
}

export const Notepad = ({ windowId, run, open, window }: WindowComponentProps) => {
	const [text, setText] = useIsolatedState<string>(windowId, 'text', '');
	const [status, setStatus] = useState<string>('');

	const wordCount = async (): Promise<void> => {
		const result = await run('notepad_stats', { text });
		if (!result.ok) {
			setStatus('Error');
			return;
		}
		const stats = result.value as NotepadStats;
		setStatus(`${stats.words} words · ${stats.characters} chars · ${stats.lines} lines`);
	};

	const insertDateTime = async (): Promise<void> => {
		const result = await run('clock_now', {});
		if (!result.ok) return;
		const reading = result.value as ClockReading;
		setText((prev) => `${prev}${reading.date} ${reading.time}`);
	};

	const menu: MenuDef[] = [
		{
			label: 'File',
			items: [
				{ label: 'New', onSelect: () => open('notepad.exe') },
				{ label: 'Clear', onSelect: () => { setText(''); setStatus(''); } },
				{ separator: true },
				{ label: 'Close', onSelect: window.close },
			],
		},
		{
			label: 'Edit',
			items: [
				{ label: 'Insert date/time', onSelect: insertDateTime },
				{ label: 'Word count', onSelect: wordCount },
			],
		},
	];

	return (
		<div className="notepad">
			<MenuBar menu={menu} />
			<textarea
				className="notepad__area"
				value={text}
				onChange={(event) => setText(event.target.value)}
				placeholder="Type here…"
				spellCheck={false}
			/>
			<div className="notepad__status">{status || `${text.length} characters`}</div>
		</div>
	);
};
