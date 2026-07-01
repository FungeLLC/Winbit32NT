/**
 * @fileoverview Clock — a live digital clock. It ticks via its own interval,
 * but also proves the loop: "Read via command" fetches the time through the
 * `clock_now` command (the same one an agent calls), showing the GUI and the
 * agent share one source of truth.
 */

import { useEffect, useState } from 'react';
import type { WindowComponentProps } from '@winbit32/desktop';

interface ClockReading {
	iso: string;
	time: string;
	date: string;
}

export const Clock = ({ run }: WindowComponentProps) => {
	const [now, setNow] = useState<Date>(() => new Date());
	const [viaCommand, setViaCommand] = useState<string>('');

	useEffect(() => {
		const id = setInterval(() => setNow(new Date()), 1000);
		return () => clearInterval(id);
	}, []);

	const readViaCommand = async (): Promise<void> => {
		const result = await run('clock_now', {});
		setViaCommand(result.ok ? (result.value as ClockReading).time : 'Error');
	};

	return (
		<div className="clock">
			<div className="clock__time">{now.toLocaleTimeString()}</div>
			<div className="clock__date">
				{now.toLocaleDateString(undefined, {
					weekday: 'long',
					year: 'numeric',
					month: 'long',
					day: 'numeric',
				})}
			</div>
			<button type="button" className="button-3d" onClick={readViaCommand}>
				Read via command
			</button>
			{viaCommand ? <div className="clock__note">clock_now → {viaCommand}</div> : null}
		</div>
	);
};
