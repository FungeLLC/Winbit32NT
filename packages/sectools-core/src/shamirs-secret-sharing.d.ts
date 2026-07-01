/**
 * Ambient types for `shamirs-secret-sharing` (v2, ESM, ships no types).
 *
 * The library is pure JS: its own `Buffer extends Uint8Array` and a
 * `globalThis.crypto.getRandomValues`-based CSPRNG, so it runs unchanged in the
 * browser and in Node. `split` returns `Uint8Array` shares; `combine` accepts
 * hex strings or byte arrays. See the upstream source for the GF(2^8) details.
 */
declare module 'shamirs-secret-sharing' {
	export interface SplitOptions {
		shares: number;
		threshold: number;
		random?: (byteLength: number) => Uint8Array;
	}

	/** Split a secret into `shares` byte arrays; any `threshold` reconstruct it. */
	export function split(secret: Uint8Array | string, options: SplitOptions): Uint8Array[];

	/** Reconstruct the secret from >= threshold shares (hex strings or bytes). */
	export function combine(shares: Array<Uint8Array | string>): Uint8Array;

	export const VERSION: string;
}
