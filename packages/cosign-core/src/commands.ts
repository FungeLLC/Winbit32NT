/**
 * @fileoverview Cosigner command descriptors — the keyless session-plane
 * commands, registered on any command-bus registry so the desktop UI and MCP
 * agents call the same handlers.
 *
 * Phase 1 (this file) is deliberately key-free: create a session invitation
 * and parse/classify one. The MPC rounds themselves (DKLS/Schnorr/FROST via
 * WASM) and vault-share handling are a later phase — they bring heavy
 * dependencies and real custody weight, and the session plane is useful
 * without them (agents can mint invitations, hand out deep links, and
 * recognise every WB32 payload family).
 */

import type { CommandDescriptor } from '@winbit32/command-bus';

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
	'Create and recognise WB32COSIGN co-signing session invitations (QR payloads and deep links). Session identity only — no keys, no funds moved.';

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
 * Build the Cosigner phase-1 command descriptors. A factory (not an exported
 * array) so each registry gets its own instances.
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
];
