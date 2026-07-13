/**
 * @fileoverview The demo app manifest — the four classic apps and the commands
 * each contributes to the bus. Registering this manifest is the whole wiring:
 * every command here becomes (a) callable from its window's UI via `run`, and
 * (b) an MCP tool via `toToolDescriptors`. One handler, two callers.
 *
 * Built by a factory (not an exported array) so callers pass it explicitly.
 */

import type { Manifest, Program } from '@winbit32/desktop';
import { createCosignCommands } from '@winbit32/cosign-core';
import { createPhraseHunterCommands, createSecToolsCommands } from '@winbit32/sectools-core';

import { Calculator } from './apps/Calculator.js';
import { Clock } from './apps/Clock.js';
import { Cosigner } from './apps/Cosigner.js';
import { Notepad } from './apps/Notepad.js';
import { Paint } from './apps/Paint.js';
import { PhraseHunter } from './apps/PhraseHunter.js';
import { ProgramManager } from './apps/ProgramManager.js';
import { SecTools } from './apps/SecTools.js';
import { evaluate } from './apps/calc/evaluate.js';

interface NotepadStats {
	characters: number;
	words: number;
	lines: number;
}

/** Pure text statistics — shared by the `notepad_stats` command. */
const textStats = (text: string): NotepadStats => {
	const trimmed = text.trim();
	return {
		characters: text.length,
		words: trimmed === '' ? 0 : trimmed.split(/\s+/).length,
		lines: text === '' ? 0 : text.split('\n').length,
	};
};

/** A random 6-digit hex colour, e.g. `#3fa9c2`. */
const randomColour = (): string =>
	`#${Math.floor(Math.random() * 0x1000000)
		.toString(16)
		.padStart(6, '0')}`;

/** The current local date/time, as the `clock_now` command returns it. */
const clockNow = (): { iso: string; time: string; date: string } => {
	const date = new Date();
	return {
		iso: date.toISOString(),
		time: date.toLocaleTimeString(),
		date: date.toLocaleDateString(undefined, {
			weekday: 'long',
			year: 'numeric',
			month: 'long',
			day: 'numeric',
		}),
	};
};

/** The four classic apps — launched from Program Manager, never the desktop. */
const apps: Program[] = [
	{
		progName: 'notepad.exe',
		title: 'Notepad',
		icon: '📝',
		component: Notepad,
		initialPosition: { x: 'auto', y: 'auto', width: 440, height: 320 },
		commands: [
			{
				name: 'notepad_stats',
				title: 'Notepad: Text Statistics',
				description: 'Count the characters, words and lines in the given text.',
				app: 'notepad.exe',
				custody: 'none',
				agentExposed: false,
				params: { text: { type: 'string', description: 'The text to measure', required: true } },
				example: { args: { text: 'hello world' }, does: 'returns { characters: 11, words: 2, lines: 1 }' },
				handler: ({ text }) => textStats(String(text ?? '')),
			},
		],
	},
	{
		progName: 'clock.exe',
		title: 'Clock',
		icon: '🕒',
		component: Clock,
		initialPosition: { x: 'auto', y: 'auto', width: 300, height: 220 },
		commands: [
			{
				name: 'clock_now',
				title: 'Clock: Current Time',
				description: 'Return the current local date and time (iso, time and date strings).',
				app: 'clock.exe',
				custody: 'none',
				agentExposed: false,
				params: {},
				handler: () => clockNow(),
			},
		],
	},
	{
		progName: 'calc.exe',
		title: 'Calculator',
		icon: '🧮',
		component: Calculator,
		initialPosition: { x: 'auto', y: 'auto', width: 248, height: 320 },
		commands: [
			{
				name: 'calc_evaluate',
				title: 'Calculator: Evaluate',
				description: 'Evaluate an arithmetic expression (+ - * / and parentheses) and return the numeric result.',
				app: 'calc.exe',
				custody: 'none',
				agentExposed: false,
				params: { expression: { type: 'string', description: 'e.g. "2 * (3 + 4)"', required: true } },
				example: { args: { expression: '2 * (3 + 4)' }, does: 'returns 14' },
				handler: ({ expression }) => evaluate(String(expression ?? '')),
			},
		],
	},
	{
		progName: 'paint.exe',
		title: 'Paintbrush',
		icon: '🎨',
		component: Paint,
		initialPosition: { x: 'auto', y: 'auto', width: 600, height: 430 },
		commands: [
			{
				name: 'paint_random_colour',
				title: 'Paintbrush: Random Colour',
				description: 'Return a random hex colour string, e.g. "#3fa9c2".',
				app: 'paint.exe',
				custody: 'none',
				agentExposed: false,
				params: {},
				handler: () => randomColour(),
			},
		],
	},
	{
		// The first crypto-adjacent app: BIP-39 + Shamir, mirroring the live
		// winbit32_* utility tools. Its five commands come straight from
		// @winbit32/sectools-core — the same handlers an MCP agent would call.
		progName: 'sectools.exe',
		title: 'Security Tools',
		icon: '🔐',
		component: SecTools,
		initialPosition: { x: 'auto', y: 'auto', width: 470, height: 400 },
		commands: createSecToolsCommands(),
	},
	{
		// The Phrase Hunter: recover a BIP-39 phrase missing one word. Its
		// single command (phrase_hunt_missing) is NT-first and lives in its
		// own app family, driven purely through the bus.
		progName: 'phunter.exe',
		title: 'Phrase Hunter',
		icon: '🕵️',
		component: PhraseHunter,
		initialPosition: { x: 'auto', y: 'auto', width: 420, height: 460 },
		commands: createPhraseHunterCommands(),
	},
	{
		// Cosigner: WB32COSIGN session plane + .wult vault load + ceremony
		// scaffolding (pending_wasm until wallet-kit Orchard FROST is mounted).
		// Window box as the original programs registry (400×520 fits a ~15×16 board).
		progName: 'cosign.exe',
		title: 'Cosigner',
		icon: '🔏',
		component: Cosigner,
		initialPosition: { x: 'auto', y: 0, width: 400, height: 520 },
		commands: createCosignCommands(),
	},
];

/** Project an app list into the launcher-item shape a program group renders. */
const toItems = (programs: Program[]) =>
	programs.map((app) => ({
		progName: app.progName,
		title: app.title,
		icon: String(app.icon ?? '🪟'),
	}));

/**
 * Build the demo manifest: Program Manager (the shell) plus the apps.
 * Program Manager opens by default, cannot be closed, and carries its program
 * groups as `params.groups` — Accessories opens, Security starts as a
 * minimised `▦` icon, exactly the original Program Manager look. No desktop
 * icons.
 */
export const createManifest = (): Manifest => {
	const SECURITY_APPS = new Set(['sectools.exe', 'phunter.exe', 'cosign.exe']);
	const isSecurity = (app: Program) => SECURITY_APPS.has(app.progName);
	const progman: Program = {
		progName: 'progman.exe',
		title: 'Program Manager',
		icon: '💾',
		component: ProgramManager,
		defaultOpen: true,
		unCloseable: true,
		invisibleToHash: true,
		// A touch taller than the original's 395×340 so the minimised group
		// icons stay visible below the open Accessories group.
		initialPosition: { x: 5, y: 5, width: 460, height: 420 },
		params: {
			groups: [
				{
					name: 'accessories.grp',
					label: 'Accessories',
					open: true,
					items: toItems(apps.filter((app) => !isSecurity(app))),
				},
				{
					name: 'security.grp',
					label: 'Security',
					items: toItems(apps.filter(isSecurity)),
				},
			],
		},
	};
	return [progman, ...apps];
};
