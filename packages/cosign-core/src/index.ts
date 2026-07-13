/**
 * @fileoverview Public surface of @winbit32/cosign-core — the protocol core of
 * the Winbit32 Cosigner: session invitations, the encrypted message envelope,
 * pluggable transports, `.wult` vault-share load, ceremony scaffolding, and
 * the command-bus commands. Wire-compatible with the deployed cosigner at
 * winbit32.com/cosign. React-free and headless-capable (Node ≥ 18).
 * Full Orchard FROST / DKLS WASM rounds land when wallet-kit is mounted.
 */

export {
	classifyCosignPayload,
	extractCosignPayload,
	matchesCosignPrefix,
	unwrapCosignUrl,
	type CosignPayloadKind,
} from './payload.js';

export {
	cosignDeepLink,
	createCosignSession,
	DEFAULT_COSIGN_APP_URL,
	DEFAULT_RELAY_URL,
	generateCosignQR,
	parseCosignQR,
	type CosignSessionParams,
} from './session.js';

export { bytesToHex, fromBase64, hexToBytes, toBase64 } from './bytes.js';

export {
	importEncKey,
	openControlMessage,
	receiveControlMessages,
	sealControlMessage,
	sendControlMessage,
	type ContinueMsg,
	type ControlMsg,
	type DoneMsg,
	type ErrorMsg,
	type JoinMsg,
	type MpcMsg,
	type SetupAckMsg,
} from './envelope.js';

export {
	BroadcastChannelTransport,
	createDefaultTransports,
	createTransport,
	HttpRelayTransport,
	ManualTransport,
	MAX_QR_CHUNK_BYTES,
	MultiTransport,
	WB32COSIGN_MANUAL_MPC_ROUND_ESTIMATE,
	webRtcAvailable,
	WebRTCTransport,
	type CosignTransport,
	type ManualTransportCallbacks,
	type TransportType,
} from './transports.js';

export { COSIGN_APP, createCosignCommands, type CosignInviteInfo } from './commands.js';

export {
	isWrappedVault,
	summariseVaultShare,
	unwrapVaultShare,
	VAULT_V2_TYPE,
	type CrossChainIdentity,
	type LoadedVaultShare,
	type OrchardFrostBundle,
	type VaultShareSummary,
} from './vaultShare.js';

export {
	abortCeremony,
	ceremonyStatus,
	clearVaultSlot,
	loadVaultIntoSlot,
	startCeremony,
	vaultStatus,
	type CeremonyRecord,
	type CeremonyStatus,
} from './ceremony.js';

