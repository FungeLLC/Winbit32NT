/**
 * Coverage for the phase-1 Cosigner commands — registered on a REAL
 * command-bus registry and executed through it, proving the descriptors are
 * valid bus commands AND valid MCP tool projections (the same parity
 * guarantee the SecTools suite makes).
 */

import { describe, expect, it } from 'vitest';

import { createCommandRegistry, toToolDescriptors } from '@winbit32/command-bus';

import { COSIGN_APP, createCosignCommands } from '../commands.js';
import { DEFAULT_COSIGN_APP_URL, DEFAULT_RELAY_URL, parseCosignQR } from '../session.js';

const registry = () => createCommandRegistry().registerAll(createCosignCommands());

describe('createCosignCommands', () => {
	it('exposes session, vault and ceremony commands', () => {
		const commands = createCosignCommands();
		expect(commands.map((c) => c.name).sort()).toEqual([
			'cosign_invite_parse',
			'cosign_session_create',
			'cosign_sign_abort',
			'cosign_sign_start',
			'cosign_sign_status',
			'cosign_vault_load',
			'cosign_vault_status',
		]);
		for (const command of commands) {
			expect(command.app).toBe(COSIGN_APP);
		}
		expect(commands.find((c) => c.name === 'cosign_session_create')?.custody).toBe('none');
		expect(commands.find((c) => c.name === 'cosign_vault_load')?.custody).toBe('cosign');
	});

	it('projects cleanly to MCP tool descriptors', () => {
		const tools = toToolDescriptors(registry());
		expect(tools.map((t) => t.name).sort()).toEqual([
			'cosign_invite_parse',
			'cosign_session_create',
			'cosign_sign_abort',
			'cosign_sign_start',
			'cosign_sign_status',
			'cosign_vault_load',
			'cosign_vault_status',
		]);
	});
});

describe('cosign_session_create', () => {
	it('mints a session on the default relay with QR payload and deep link', async () => {
		const result = await registry().execute('cosign_session_create', {});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const value = result.value as {
			sessionId: string;
			relayUrl: string;
			qrPayload: string;
			deepLink: string;
		};
		expect(value.relayUrl).toBe(DEFAULT_RELAY_URL);
		const parsed = parseCosignQR(value.qrPayload);
		expect(parsed?.sessionId).toBe(value.sessionId);
		expect(parsed?.relayUrl).toBe(DEFAULT_RELAY_URL);
		expect(value.deepLink).toBe(`${DEFAULT_COSIGN_APP_URL}#${value.qrPayload}`);
	});

	it('honours an empty relayUrl (local-only session) and a custom appUrl', async () => {
		const result = await registry().execute('cosign_session_create', {
			relayUrl: '',
			appUrl: 'https://example.test/cosign.html',
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const value = result.value as { relayUrl: string; qrPayload: string; deepLink: string };
		expect(value.relayUrl).toBe('');
		expect(value.deepLink).toBe(`https://example.test/cosign.html#${value.qrPayload}`);
	});
});

describe('cosign_invite_parse', () => {
	it('parses a WB32COSIGN payload to session details', async () => {
		const qr = `WB32COSIGN:1:sess-uuid:${'ab'.repeat(32)}:https://cosign.winbit32.com`;
		const result = await registry().execute('cosign_invite_parse', { payload: qr });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.value).toEqual({
			kind: 'wb32cosign',
			payload: qr,
			sessionId: 'sess-uuid',
			relayUrl: 'https://cosign.winbit32.com',
			hasEncKey: true,
		});
	});

	it('extracts the payload from a multi-line .txt body', async () => {
		const body = ['# Cosigner: paste the line below', '', 'WB32XMR:1:sess:enc:relay'].join('\n');
		const result = await registry().execute('cosign_invite_parse', { payload: body });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.value).toEqual({ kind: 'wb32xmr', payload: 'WB32XMR:1:sess:enc:relay' });
	});

	it('unwraps a deep link to the inner WB32COSIGN payload', async () => {
		const qr = `WB32COSIGN:1:sess-uuid:${'cd'.repeat(32)}`;
		const link = `https://winbit32.com/cosign.html#${qr}`;
		const result = await registry().execute('cosign_invite_parse', { payload: link });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const value = result.value as { kind: string; payload: string; sessionId?: string };
		expect(value.kind).toBe('wb32cosign');
		expect(value.payload).toBe(qr);
		expect(value.sessionId).toBe('sess-uuid');
	});

	it('classifies the other families without inventing session details', async () => {
		for (const [payload, kind] of [
			['WB32DKG:1:a:b', 'wb32dkg'],
			['WB32MDKG:1:a:b', 'wb32mdkg'],
			['vultisig://signtransaction?session=x', 'vultisig'],
			['https://example.test/page.html', 'url'],
			['complete rubbish', 'unknown'],
		] as const) {
			const result = await registry().execute('cosign_invite_parse', { payload });
			expect(result.ok).toBe(true);
			if (!result.ok) continue;
			expect(result.value).toEqual({ kind, payload });
		}
	});

	it('fails cleanly on an empty payload', async () => {
		const result = await registry().execute('cosign_invite_parse', { payload: '   ' });
		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.error.code).toBe('command_failed');
		expect(result.error.message).toMatch(/empty payload/i);
	});
});
