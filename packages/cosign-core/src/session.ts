/**
 * @fileoverview WB32COSIGN session identity: the QR payload codec, session
 * creation, and the human-clickable deep link.
 *
 * A cosign session is identified by `(sessionId, encKeyHex[, relayUrl])`,
 * carried in a compact QR payload:
 *
 *     WB32COSIGN:<version>:<sessionId>:<encKeyHex>[:<relayUrl>]
 *
 * The initiator generates it (`createCosignSession`) and shows it as a QR /
 * deep link; the cosigner scans and parses it (`parseCosignQR`). The
 * `encKeyHex` is the AES-256-GCM session key for the message envelope (see
 * `envelope.ts`) — the relay only ever sees ciphertext. Wire format is
 * byte-identical to the original WINBIT32 `cosignerRelay.ts`, so payloads
 * interoperate with the deployed cosigner at winbit32.com/cosign.
 */

import { bytesToHex } from './bytes.js';
import { unwrapCosignUrl } from './payload.js';

/** The public WB32 cosign relay (ICE signalling + message queue). */
export const DEFAULT_RELAY_URL = 'https://cosign.winbit32.com';

/** Where the hosted cosigner app lives (deep-link target). */
export const DEFAULT_COSIGN_APP_URL = 'https://winbit32.com/cosign.html';

const QR_PREFIX = 'WB32COSIGN';
const PROTOCOL_VERSION = 1;

/** Identity of one WB32COSIGN session (both sides hold the same params). */
export interface CosignSessionParams {
	sessionId: string;
	/** AES-256-GCM session key, 64 hex chars. */
	encKeyHex: string;
	/** Relay base URL; empty string means "use the default relay". */
	relayUrl: string;
}

/** Encode session params as the `WB32COSIGN:1:…` QR payload. */
export const generateCosignQR = (params: CosignSessionParams): string => {
	const r = params.relayUrl ? `:${params.relayUrl}` : '';
	return `${QR_PREFIX}:${PROTOCOL_VERSION}:${params.sessionId}:${params.encKeyHex}${r}`;
};

/**
 * Parse a `WB32COSIGN:` QR payload — bare or URL-wrapped (deep link, see
 * `unwrapCosignUrl` in payload.ts) — back to session params. Returns
 * `null` for anything else (standard Vultisig SignTransaction URLs are a
 * different family and are deliberately not matched here).
 */
export const parseCosignQR = (raw: string): CosignSessionParams | null => {
	const qr = unwrapCosignUrl(raw);
	if (!qr.startsWith(`${QR_PREFIX}:`)) return null;
	const parts = qr.split(':');
	if (parts.length < 4) return null;
	if (parseInt(parts[1], 10) !== PROTOCOL_VERSION) return null;
	return {
		sessionId: parts[2],
		encKeyHex: parts[3],
		// The relay URL itself contains ':' (https://…) — rejoin the tail.
		relayUrl: parts.length >= 5 ? parts.slice(4).join(':') : '',
	};
};

/**
 * Create a fresh cosign session (initiator side): a random UUID session id
 * and a random 256-bit envelope key from the runtime CSPRNG.
 */
export const createCosignSession = (
	relayUrl?: string,
): { params: CosignSessionParams; qrPayload: string } => {
	const sessionId = crypto.randomUUID();
	const encKeyHex = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
	const params: CosignSessionParams = { sessionId, encKeyHex, relayUrl: relayUrl ?? '' };
	return { params, qrPayload: generateCosignQR(params) };
};

/**
 * The human-clickable equivalent of the QR: `<appUrl>[?skin=…]#WB32COSIGN:…`.
 * The hosted cosigner consumes the hash (strictly prefix-matched) and starts
 * the join flow — this is what `make_payment`-style agent tools hand back
 * beside the raw QR payload.
 *
 * `skin` picks the hosted page's chrome: links minted by the Zcash Purse
 * carry `skin: 'purse'` (pink Friendship-Locket dress); everything else
 * omits it and gets the default Minesweeper disguise.
 */
export const cosignDeepLink = (
	payload: string | CosignSessionParams,
	appUrl: string = DEFAULT_COSIGN_APP_URL,
	skin?: string,
): string => {
	const qr = typeof payload === 'string' ? payload : generateCosignQR(payload);
	const query = skin ? `?skin=${encodeURIComponent(skin)}` : '';
	return `${appUrl}${query}#${qr}`;
};
