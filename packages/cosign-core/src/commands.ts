/**
 * @fileoverview Cosigner command descriptors — session plane (phase 1) plus
 * vault load and ceremony scaffolding (phase 2). Registered on any
 * command-bus registry so the desktop UI and MCP agents call the same
 * handlers.
 *
 * Vault load unwraps WINBIT32 `.wult` shares (custody: local). Ceremony
 * commands validate vault + invitation and park a job in `pending_wasm`
 * until the wallet-kit Orchard FROST initiator is mounted.
 */

import type { CommandDescriptor } from '@winbit32/command-bus';

import {
	abortCeremony,
	ceremonyStatus,
	loadVaultIntoSlot,
	startCeremony,
	vaultStatus,
} from './ceremony.js';
import { classifyCosignPayload, extractCosignPayload, type CosignPayloadKind } from './payload.js';
import {
	cosignDeepLink,
	createCosignSession,
	DEFAULT_COSIGN_APP_URL,
	DEFAULT_RELAY_URL,
	parseCosignQR,
} from './session.js';

/** The app id every Cosigner command groups under. */
export const COSIGN_APP = 'cosign.exe';

const SUMMARY =
	'Create and recognise WB32COSIGN co-signing session invitations; load a .wult share; park a ceremony until WASM is mounted.';

/** What `cosign_invite_parse` returns. */
export interface CosignInviteInfo {
	/** Payload family (wb32cosign / wb32dkg / wb32mdkg / wb32xmr / vultisig / url / unknown). */
	kind: CosignPayloadKind;
	/** The extracted payload line (comment lines stripped). */
	payload: string;
	/** Session id — only for parseable WB32COSIGN payloads. */
	sessionId?: string;
	/** Relay base URL ('' = local-only session) — only for WB32COSIGN. */
	relayUrl?: string;
	/** True when the payload carries the AES session key — only for WB32COSIGN. */
	hasEncKey?: boolean;
}

/**
 * A deep link (`…cosign.html#WB32COSIGN:…`) IS an invitation — unwrap the
 * hash so callers get the inner payload's classification, not just 'url'.
 */
const resolvePayload = (raw: string): { kind: CosignPayloadKind; payload: string } => {
	const kind = classifyCosignPayload(raw);
	if (kind !== 'url') return { kind, payload: raw };
	const hashAt = raw.indexOf('#');
	if (hashAt === -1) return { kind, payload: raw };
	const inner = decodeURIComponent(raw.slice(hashAt + 1));
	const innerKind = classifyCosignPayload(inner);
	return innerKind === 'unknown' || innerKind === 'url'
		? { kind, payload: raw }
		: { kind: innerKind, payload: inner };
};

/**
 * Build the Cosigner command descriptors. A factory (not an exported array)
 * so each registry gets its own instances.
 */
export const createCosignCommands = (): CommandDescriptor[] => [
	{
		name: 'cosign_session_create',
		title: 'Create a Co-signing Session Invitation',
		description:
			'Mint a fresh WB32COSIGN session: a random session id and AES-256-GCM envelope key, returned as the QR payload plus a clickable deep link. Share either with the co-signing device. The relay only ever sees ciphertext. No keys or funds are involved — this is session identity only.',
		app: COSIGN_APP,
		custody: 'none',
		summary: SUMMARY,
		params: {
			relayUrl: {
				type: 'string',
				description: `Relay base URL for cross-device transport. Omit for the default (${DEFAULT_RELAY_URL}); pass an empty string for a local-only (same-device / air-gapped QR) session.`,
				default: DEFAULT_RELAY_URL,
			},
			appUrl: {
				type: 'string',
				description: `Cosigner app URL the deep link points at. Default: ${DEFAULT_COSIGN_APP_URL}`,
				default: DEFAULT_COSIGN_APP_URL,
			},
		},
		example: {
			args: {},
			does: 'returns { sessionId, qrPayload: "WB32COSIGN:1:…", deepLink: "https://winbit32.com/cosign.html#WB32COSIGN:…" }',
		},
		handler: ({ relayUrl, appUrl }) => {
			const relay = relayUrl === undefined ? DEFAULT_RELAY_URL : String(relayUrl);
			const { params, qrPayload } = createCosignSession(relay);
			return {
				sessionId: params.sessionId,
				relayUrl: params.relayUrl,
				qrPayload,
				deepLink: cosignDeepLink(qrPayload, appUrl === undefined ? undefined : String(appUrl)),
			};
		},
	},
	{
		name: 'cosign_invite_parse',
		title: 'Parse a Co-signing Invitation',
		description:
			'Classify a pasted invitation (QR text, file body or deep link) into its payload family — WB32COSIGN co-sign session, WB32DKG/WB32MDKG DKG joiner, WB32XMR Monero session, vultisig:// link or plain URL — extracting the payload line from multi-line bodies and unwrapping deep-link hashes. For WB32COSIGN payloads also returns the session id and relay URL. Read-only; parses locally and stores nothing.',
		app: COSIGN_APP,
		custody: 'none',
		summary: SUMMARY,
		params: {
			payload: {
				type: 'string',
				description: 'The invitation text: a scanned QR string, a pasted/imported body (comment lines fine) or a deep link',
				required: true,
			},
		},
		example: {
			args: { payload: 'WB32COSIGN:1:0b0e6918-6e51-4d1e-a446-97f0cfca4b64:a1b2…:https://cosign.winbit32.com' },
			does: "returns { kind: 'wb32cosign', sessionId, relayUrl, hasEncKey: true }",
		},
		handler: ({ payload }) => {
			const extracted = extractCosignPayload(payload);
			if (!extracted) throw new Error('Empty payload — paste the invitation text or scanned QR string.');
			const { kind, payload: line } = resolvePayload(extracted);
			const info: CosignInviteInfo = { kind, payload: line };
			if (kind === 'wb32cosign') {
				const parsed = parseCosignQR(line);
				if (parsed) {
					info.sessionId = parsed.sessionId;
					info.relayUrl = parsed.relayUrl;
					info.hasEncKey = parsed.encKeyHex.length > 0;
				}
			}
			return info;
		},
	},
	{
		name: 'cosign_vault_load',
		title: 'Load a Co-signing Vault Share',
		description:
			'Load a WINBIT32 `.wult` (winbit32-vault-v2) co-signing share from its file body. Decrypts password-protected FROST payloads via PBKDF2+AES-GCM (same parameters as wallet-kit). Returns a vaultId and an agent-safe summary (no key material). Native Vultisig `.vult` files are rejected until the SDK lands in NT.',
		app: COSIGN_APP,
		custody: 'cosign',
		summary: SUMMARY,
		params: {
			content: {
				type: 'string',
				description: 'Raw file body of a .wult share (JSON)',
				required: true,
			},
			password: {
				type: 'string',
				description: 'Password when the share is encrypted',
			},
		},
		example: {
			args: { content: '{"type":"winbit32-vault-v2",…}' },
			does: "returns { vaultId, summary: { hasOrchardFrost, identityHint, … } }",
		},
		handler: async ({ content, password }) => {
			const body = String(content ?? '');
			if (!body.trim()) throw new Error('content is required — pass the .wult file body.');
			const pw = password === undefined || password === '' ? undefined : String(password);
			return loadVaultIntoSlot(body, pw);
		},
	},
	{
		name: 'cosign_vault_status',
		title: 'Vault Share Status',
		description:
			'Return an agent-safe summary of a previously loaded vault share (by vaultId, or the most recently loaded share). Never returns key material.',
		app: COSIGN_APP,
		custody: 'cosign',
		summary: SUMMARY,
		params: {
			vaultId: {
				type: 'string',
				description: 'Vault slot id from cosign_vault_load. Omit for the most recently loaded share.',
			},
		},
		handler: ({ vaultId }) =>
			vaultStatus(vaultId === undefined || vaultId === '' ? undefined : String(vaultId)),
	},
	{
		name: 'cosign_sign_start',
		title: 'Start a Co-signing Ceremony',
		description:
			'Bind a loaded vault share to a WB32COSIGN invitation and open a ceremony job. Until Orchard FROST / DKLS WASM is mounted in NT the job parks in status pending_wasm (vault + session validated; no funds moved).',
		app: COSIGN_APP,
		custody: 'cosign',
		summary: SUMMARY,
		params: {
			vaultId: {
				type: 'string',
				description: 'Vault slot id from cosign_vault_load',
				required: true,
			},
			invitePayload: {
				type: 'string',
				description: 'WB32COSIGN:1:… invitation line (or extractable body)',
				required: true,
			},
		},
		example: {
			args: { vaultId: 'vault_…', invitePayload: 'WB32COSIGN:1:…' },
			does: "returns { ceremonyId, status: 'pending_wasm', session, message }",
		},
		handler: ({ vaultId, invitePayload }) => {
			const extracted = extractCosignPayload(invitePayload) ?? String(invitePayload ?? '');
			const { payload: line } = resolvePayload(extracted);
			return startCeremony({ vaultId: String(vaultId), invitePayload: line });
		},
	},
	{
		name: 'cosign_sign_status',
		title: 'Co-signing Ceremony Status',
		description: 'Return the status of a ceremony started with cosign_sign_start.',
		app: COSIGN_APP,
		custody: 'cosign',
		summary: SUMMARY,
		params: {
			ceremonyId: {
				type: 'string',
				description: 'Ceremony id from cosign_sign_start',
				required: true,
			},
		},
		handler: ({ ceremonyId }) => ceremonyStatus(String(ceremonyId)),
	},
	{
		name: 'cosign_sign_abort',
		title: 'Abort a Co-signing Ceremony',
		description: 'Mark a ceremony as aborted. Safe to call on pending_wasm jobs.',
		app: COSIGN_APP,
		custody: 'cosign',
		summary: SUMMARY,
		params: {
			ceremonyId: {
				type: 'string',
				description: 'Ceremony id from cosign_sign_start',
				required: true,
			},
		},
		handler: ({ ceremonyId }) => abortCeremony(String(ceremonyId)),
	},
];
