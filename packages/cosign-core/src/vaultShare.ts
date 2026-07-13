/**
 * @fileoverview Loader for a single WINBIT32 vault co-signing share (`.wult`).
 *
 * Faithful port of `@winbit32/wallet-kit` `src/cosign/vaultShare.ts` so a
 * share exported from WINBIT32 opens here unchanged. Native Vultisig `.vult`
 * files need the Vultisig SDK + WASM and are rejected with a clear error
 * until that stack lands in NT.
 *
 * When `encrypted` is true each FROST payload is PBKDF2-SHA-256 (600k iters)
 * → AES-GCM-256, packed as `base64(salt).base64(iv).base64(ciphertext)`.
 * These parameters MUST match WINBIT32 / wallet-kit exactly.
 */

/** On-disk type tag for the WINBIT32 vault wrapper. */
export const VAULT_V2_TYPE = 'winbit32-vault-v2';

const FROST_KDF_ITER = 600_000;

/** Opaque Orchard FROST key bundle (shape owned by the orchard FROST WASM). */
export type OrchardFrostBundle = Record<string, unknown>;

export interface CrossChainIdentity {
	hexChainCode: string;
	publicKeyEcdsa: string;
}

/** What {@link unwrapVaultShare} returns after a successful load. */
export interface LoadedVaultShare {
	/** base64 Vultisig SDK protobuf export (transparent/EVM shares). */
	sdkVaultString: string;
	/** Decrypted Orchard FROST bundle, or null if the file carries none. */
	orchardFrost: OrchardFrostBundle | null;
	/** Opaque base64 Sapling FROST bundle, or null. */
	saplingBundleBase64: string | null;
	/** Chain code + ECDSA pubkey for deterministic Zcash/UA derivation. */
	crossChainIdentity: CrossChainIdentity | null;
	/** Whether the file required (and was opened with) a password. */
	encrypted: boolean;
}

/** Agent-safe summary — no raw key material. */
export interface VaultShareSummary {
	encrypted: boolean;
	hasOrchardFrost: boolean;
	hasSaplingFrost: boolean;
	hasCrossChainIdentity: boolean;
	/** Short fingerprint of the ECDSA pubkey when present. */
	identityHint: string | null;
	/** Byte length of the SDK vault protobuf (presence only). */
	sdkVaultBytes: number;
}

const b64Enc = (buf: ArrayBuffer | Uint8Array): string => {
	const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
	let bin = '';
	for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
	return btoa(bin);
};

const b64Dec = (str: string): Uint8Array => {
	const bin = atob(str);
	const a = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
	return a;
};

const getSubtle = (): SubtleCrypto => {
	const c = globalThis.crypto as Crypto | undefined;
	if (!c?.subtle) {
		throw new Error(
			'Web Crypto API unavailable — a secure (HTTPS) context is required to open an encrypted share.',
		);
	}
	return c.subtle;
};

const getRandomBytes = (n: number): Uint8Array => {
	const c = globalThis.crypto as Crypto;
	return c.getRandomValues(new Uint8Array(n));
};

const frostEncrypt = async (jsonStr: string, password: string): Promise<string> => {
	const subtle = getSubtle();
	const enc = new TextEncoder();
	const salt = getRandomBytes(16);
	const iv = getRandomBytes(12);
	const km = await subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
	const key = await subtle.deriveKey(
		{ name: 'PBKDF2', salt: salt as BufferSource, iterations: FROST_KDF_ITER, hash: 'SHA-256' },
		km,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt'],
	);
	const ct = await subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, enc.encode(jsonStr));
	return `${b64Enc(salt)}.${b64Enc(iv)}.${b64Enc(ct)}`;
};

const frostDecrypt = async (encoded: string, password: string): Promise<string> => {
	const [sB, iB, cB] = encoded.split('.');
	if (!sB || !iB || !cB) throw new Error('Malformed encrypted share blob.');
	const subtle = getSubtle();
	const km = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
		'deriveKey',
	]);
	const key = await subtle.deriveKey(
		{ name: 'PBKDF2', salt: b64Dec(sB) as BufferSource, iterations: FROST_KDF_ITER, hash: 'SHA-256' },
		km,
		{ name: 'AES-GCM', length: 256 },
		false,
		['decrypt'],
	);
	let plain: ArrayBuffer;
	try {
		plain = await subtle.decrypt(
			{ name: 'AES-GCM', iv: b64Dec(iB) as BufferSource },
			key,
			b64Dec(cB) as BufferSource,
		);
	} catch {
		throw new Error('Incorrect password (could not decrypt the share).');
	}
	return new TextDecoder().decode(plain);
};

/** Cheap structural sniff for a `.wult` v2 wrapper (never throws). */
export const isWrappedVault = (content: unknown): boolean => {
	if (typeof content !== 'string' || content[0] !== '{') return false;
	try {
		return (JSON.parse(content) as { type?: string })?.type === VAULT_V2_TYPE;
	} catch {
		return false;
	}
};

/**
 * Load a `.wult` share, decrypting its FROST payloads when a password is set.
 * Throws if the content isn't a v2 wrapper or the password is wrong.
 */
export const unwrapVaultShare = async (
	content: string,
	password?: string,
): Promise<LoadedVaultShare> => {
	let obj: Record<string, unknown>;
	try {
		obj = JSON.parse(content) as Record<string, unknown>;
	} catch {
		throw new Error('This file is not a valid Winbit32 vault share.');
	}
	if (obj?.type !== VAULT_V2_TYPE) {
		if (typeof content === 'string' && (content.includes('vault') || content.trim().startsWith('ewo'))) {
			throw new Error(
				'Native Vultisig .vult import needs the Vultisig SDK (not yet in NT). Export a WINBIT32 .wult share instead.',
			);
		}
		throw new Error('Not a Winbit32 co-signing share (.wult).');
	}

	const encrypted = Boolean(obj.encrypted);
	if (encrypted && !password) {
		throw new Error('This share is password-protected. Enter its password to open it.');
	}

	const result: LoadedVaultShare = {
		sdkVaultString: String(obj.vaultData ?? ''),
		orchardFrost: null,
		saplingBundleBase64: null,
		crossChainIdentity: null,
		encrypted,
	};

	const identity = obj.crossChainIdentity as CrossChainIdentity | undefined;
	if (identity?.hexChainCode && identity?.publicKeyEcdsa) {
		result.crossChainIdentity = {
			hexChainCode: identity.hexChainCode,
			publicKeyEcdsa: identity.publicKeyEcdsa,
		};
	}

	const frost = obj.frost as { orchard?: unknown; sapling?: unknown } | undefined;
	if (frost?.orchard) {
		const raw =
			encrypted && password ? await frostDecrypt(String(frost.orchard), password) : frost.orchard;
		result.orchardFrost = typeof raw === 'string' ? (JSON.parse(raw) as OrchardFrostBundle) : (raw as OrchardFrostBundle);
	}

	if (frost?.sapling) {
		try {
			const raw =
				encrypted && password ? await frostDecrypt(String(frost.sapling), password) : frost.sapling;
			result.saplingBundleBase64 = typeof raw === 'string' ? raw : null;
		} catch (err) {
			console.warn('Sapling share extraction failed:', err instanceof Error ? err.message : err);
		}
	}

	return result;
};

/** Strip key material for UI / MCP status responses. */
export const summariseVaultShare = (share: LoadedVaultShare): VaultShareSummary => {
	const pub = share.crossChainIdentity?.publicKeyEcdsa ?? null;
	return {
		encrypted: share.encrypted,
		hasOrchardFrost: share.orchardFrost !== null,
		hasSaplingFrost: share.saplingBundleBase64 !== null,
		hasCrossChainIdentity: share.crossChainIdentity !== null,
		identityHint: pub ? `${pub.slice(0, 8)}…${pub.slice(-4)}` : null,
		sdkVaultBytes: share.sdkVaultString.length,
	};
};

/** Test-only helpers (build encrypted fixtures). */
export const __test_internals = { frostEncrypt, frostDecrypt };
