/**
 * @fileoverview Paint — a freehand canvas. Primarily a stress-test of the
 * windowing (pointer drawing inside a draggable/resizable frame). "Random
 * colour" runs the `paint_random_colour` command, keeping even this app on the
 * one command surface.
 */

import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { WindowComponentProps } from '@winbit32/desktop';

const PALETTE = [
	'#000000', '#7f7f7f', '#880015', '#ed1c24', '#ff7f27', '#fff200',
	'#22b14c', '#00a2e8', '#3f48cc', '#a349a4', '#ffffff', '#c3c3c3',
];

const CANVAS_WIDTH = 560;
const CANVAS_HEIGHT = 320;

export const Paint = ({ run }: WindowComponentProps) => {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const isDrawing = useRef(false);
	const [colour, setColour] = useState<string>('#000000');
	const [brush, setBrush] = useState<number>(4);

	const pointAt = (event: ReactPointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
		const rect = event.currentTarget.getBoundingClientRect();
		return {
			x: ((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH,
			y: ((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT,
		};
	};

	const start = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
		const ctx = canvasRef.current?.getContext('2d');
		if (!ctx) return;
		isDrawing.current = true;
		const { x, y } = pointAt(event);
		ctx.beginPath();
		ctx.moveTo(x, y);
		event.currentTarget.setPointerCapture?.(event.pointerId);
	};

	const draw = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
		if (!isDrawing.current) return;
		const ctx = canvasRef.current?.getContext('2d');
		if (!ctx) return;
		const { x, y } = pointAt(event);
		ctx.strokeStyle = colour;
		ctx.lineWidth = brush;
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.lineTo(x, y);
		ctx.stroke();
	};

	const stop = (): void => {
		isDrawing.current = false;
	};

	const clear = (): void => {
		const ctx = canvasRef.current?.getContext('2d');
		if (ctx) ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
	};

	const randomColour = async (): Promise<void> => {
		const result = await run('paint_random_colour', {});
		if (result.ok) setColour(String(result.value));
	};

	return (
		<div className="paint">
			<div className="paint__toolbar">
				{PALETTE.map((swatch) => (
					<button
						key={swatch}
						type="button"
						className={`paint__swatch${colour === swatch ? ' is-active' : ''}`}
						style={{ background: swatch }}
						aria-label={swatch}
						onClick={() => setColour(swatch)}
					/>
				))}
				<label className="paint__brush">
					Size
					<input
						type="range"
						min={1}
						max={28}
						value={brush}
						onChange={(event) => setBrush(Number(event.target.value))}
					/>
				</label>
				<button type="button" className="button-3d" onClick={randomColour}>
					Random
				</button>
				<button type="button" className="button-3d" onClick={clear}>
					Clear
				</button>
			</div>
			<canvas
				ref={canvasRef}
				width={CANVAS_WIDTH}
				height={CANVAS_HEIGHT}
				className="paint__canvas"
				onPointerDown={start}
				onPointerMove={draw}
				onPointerUp={stop}
				onPointerLeave={stop}
				onPointerCancel={stop}
			/>
		</div>
	);
};
