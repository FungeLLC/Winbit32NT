/**
 * @fileoverview Co-sign payload extraction and classification.
 *
 * A cosign invitation reaches the app via QR scan (single line), copy-paste,
 * a `.txt` import, or a deep-link URL hash. Older invitation exports carried a
 * leading `# Cosigner: paste below…` comment block, which broke consumers that
 * expected a `WB32*:` / `vultisig://` prefix at column 0. These helpers
 * normalise all of those shapes. Ported verbatim from the original WINBIT32
 * `helpers/cosignPayload.ts` (same regex, same lenient fallback).
 */

const COSIGN_PREFIX_RE = /^(WB32(?:COSIGN|DKG|MDKG|XMR):|vultisig:\/\/|https?:\/\/)/i;

/** What family a cosign payload belongs to (which ceremony it starts). */
export type CosignPayloadKind =
	| 'wb32cosign' // Vultisig-share MPC co-sign session (DKLS/Schnorr/FROST)
	| 'wb32dkg' // Zcash Orchard FROST proper-DKG joiner
	| 'wb32mdkg' // Monero FROST DKG joiner
	| 'wb32xmr' // Monero FROST cosign session
	| 'vultisig' // standard Vultisig SignTransaction deep link
	| 'url' // http(s) link (e.g. a cosign.html deep link)
	| 'unknown';

/**
 * True only for strings that start with a known cosign payload prefix.
 * Use this when consuming payloads from ambient sources (e.g. the URL hash)
 * where {@link extractCosignPayload}'s lenient whole-body fallback would
 * misfire on unrelated content (desktop hash routes, etc).
 */
export const matchesCosignPrefix = (raw: unknown): boolean =>
	typeof raw === 'string' && COSIGN_PREFIX_RE.test(raw.trim());

/**
 * Pull the payload line out of a pasted / imported invitation body.
 *
 * - Single-line payloads pass through untouched.
 * - Multi-line bodies are split on newlines; comment (`#`) and blank lines
 *   are skipped and the first line matching a known prefix is returned.
 * - Returns `null` only when the input itself is empty / whitespace / not a
 *   string. If no recognised prefix is found the trimmed body is returned so
 *   downstream parsers that sniff more than the prefix keep working.
 */
export const extractCosignPayload = (raw: unknown): string | null => {
	const s = typeof raw === 'string' ? raw.trim() : '';
	if (!s) return null;
	if (!s.includes('\n') && COSIGN_PREFIX_RE.test(s)) {
		return s;
	}
	const lines = s.split(/\r?\n/);
	for (const lineRaw of lines) {
		const line = lineRaw.trim();
		if (!line) continue;
		if (line.startsWith('#')) continue;
		if (COSIGN_PREFIX_RE.test(line)) {
			return line;
		}
	}
	return s;
};

/** Classify a (already extracted) payload line by its prefix. */
export const classifyCosignPayload = (payload: string): CosignPayloadKind => {
	const p = payload.trim();
	if (/^WB32COSIGN:/i.test(p)) return 'wb32cosign';
	if (/^WB32DKG:/i.test(p)) return 'wb32dkg';
	if (/^WB32MDKG:/i.test(p)) return 'wb32mdkg';
	if (/^WB32XMR:/i.test(p)) return 'wb32xmr';
	if (/^vultisig:\/\//i.test(p)) return 'vultisig';
	if (/^https?:\/\//i.test(p)) return 'url';
	return 'unknown';
};
