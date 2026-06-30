// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import {
	createCommandRegistry,
	toToolDescriptors,
	type CommandRegistry,
} from '@winbit32/command-bus';

import { DesktopStateProvider } from '../../state/DesktopStateProvider.js';
import { registerManifestCommands } from '../../manifest/registry.js';
import type { Manifest } from '../../manifest/types.js';
import { WindowManager } from '../WindowManager.js';
import type { WindowComponentProps } from '../types.js';

afterEach(cleanup);

let idCounter = 0;
const newId = () => `w${++idCounter}`;
beforeEach(() => {
	idCounter = 0;
});

/** A window app that drives the command bus and its own window controls. */
const DemoApp = ({ run, window, open }: WindowComponentProps) => {
	const [out, setOut] = useState('');
	return (
		<div>
			<button
				onClick={async () => {
					const result = await run('demo_echo', { text: 'hi' });
					setOut(result.ok ? String(result.value) : `err:${result.error.code}`);
				}}
			>
				echo
			</button>
			<span data-testid="out">{out}</span>
			<button data-testid="open-notes" onClick={() => open('notes.exe')}>
				open notes
			</button>
			<button data-testid="self-min" onClick={window.minimize}>
				min
			</button>
			<button data-testid="self-close" onClick={window.close}>
				close
			</button>
		</div>
	);
};

const NotesApp = () => <div data-testid="notes">notes</div>;

const manifest: Manifest = [
	{
		progName: 'demo.exe',
		title: 'Demo',
		icon: '🧪',
		defaultOpen: true,
		component: DemoApp,
		commands: [
			{
				name: 'demo_echo',
				title: 'Echo',
				description: 'Echo some text back.',
				app: 'demo.exe',
				params: { text: { type: 'string', description: 'text to echo', required: true } },
				handler: (input) => `echo:${String(input.text)}`,
			},
		],
	},
	{ progName: 'notes.exe', title: 'Notes', component: NotesApp },
];

const win = (progName: string): HTMLElement | null =>
	document.querySelector(`[data-progname="${progName}"]`);

const mount = (registry?: CommandRegistry) =>
	render(
		<DesktopStateProvider>
			<WindowManager programs={manifest} registry={registry} generateId={newId} />
		</DesktopStateProvider>,
	);

describe('WindowManager — the UI ↔ MCP loop', () => {
	it('runs a window button through the same handler an MCP agent would', async () => {
		const bus = createCommandRegistry();
		registerManifestCommands(bus, manifest);
		mount(bus);

		// The default-open window is on screen.
		expect(win('demo.exe')).toBeTruthy();
		expect(screen.getByText('Demo')).toBeTruthy();

		// UI path: the button runs the command via the bus.
		fireEvent.click(screen.getByText('echo'));
		await waitFor(() => expect(screen.getByTestId('out').textContent).toBe('echo:hi'));

		// MCP path: the very same command is mounted as a tool, same result.
		const echo = toToolDescriptors(bus).find((t) => t.name === 'demo_echo');
		expect(echo).toBeTruthy();
		await expect(echo!.handler({ text: 'hi' })).resolves.toBe('echo:hi');
	});

	it('resolves a no_registry failure when mounted without a bus', async () => {
		mount(undefined);
		fireEvent.click(screen.getByText('echo'));
		await waitFor(() => expect(screen.getByTestId('out').textContent).toBe('err:no_registry'));
	});
});

describe('WindowManager — window controls', () => {
	it('minimises to the taskbar, restores, then closes', () => {
		const bus = createCommandRegistry();
		registerManifestCommands(bus, manifest);
		mount(bus);

		expect(win('demo.exe')).toBeTruthy();

		fireEvent.click(screen.getByTestId('self-min'));
		expect(win('demo.exe')!.style.display).toBe('none');
		const taskbar = screen.getByTestId('wb-taskbar');
		expect(taskbar).toBeTruthy();

		fireEvent.click(within(taskbar).getByText(/Demo/));
		expect(win('demo.exe')!.style.display).not.toBe('none');

		fireEvent.click(screen.getByTestId('self-close'));
		expect(win('demo.exe')).toBeNull();
	});

	it('opens another window from a window component', () => {
		const bus = createCommandRegistry();
		registerManifestCommands(bus, manifest);
		mount(bus);

		expect(win('notes.exe')).toBeNull();
		fireEvent.click(screen.getByTestId('open-notes'));
		expect(win('notes.exe')).toBeTruthy();
		expect(screen.getByTestId('notes')).toBeTruthy();
	});

	it('closes a window via the context menu', () => {
		const bus = createCommandRegistry();
		registerManifestCommands(bus, manifest);
		mount(bus);

		fireEvent.contextMenu(win('demo.exe')!);
		const menu = screen.getByTestId('wb-contextmenu');
		fireEvent.click(within(menu).getByText('Close'));
		expect(win('demo.exe')).toBeNull();
	});
});
