# @winbit32/cosign-core

The **protocol core of the Winbit32 Cosigner**: WB32COSIGN session
invitations, the encrypted message envelope, pluggable transports, `.wult`
vault-share load, and ceremony scaffolding, plus ready-made
[command-bus](../command-bus) descriptors. React-free, browser **and**
Node ≥ 18 (headless-capable), and **wire-compatible with the deployed
cosigner** at [winbit32.com/cosign](https://winbit32.com/cosign.html) for the
session plane — payloads, envelopes and relay calls interoperate both ways.

**Honest status:** session mint/parse and `.wult` load work. Ceremony commands
validate vault + invitation then park at `pending_wasm` until Orchard FROST /
DKLS WASM (wallet-kit initiator) is mounted. This package does **not** yet
complete a co-sign.

> **Custody note:** session commands are `custody: 'none'`. Vault and sign
> commands are `custody: 'cosign'`. Process-local vault slots hold share
> material in memory only (never written to disk); status responses strip
> key material.

## What's inside

| Area | Exports | Notes |
| --- | --- | --- |
| Payload | `extractCosignPayload`, `matchesCosignPrefix`, `classifyCosignPayload`, `unwrapCosignUrl` | Normalises QR scans, pasted/imported bodies and deep links |
| Session | `createCosignSession`, `generateCosignQR`, `parseCosignQR`, `cosignDeepLink` | `WB32COSIGN:1:<session>:<encKey>[:<relay>]` codec |
| Envelope | `importEncKey`, `sealControlMessage`, `openControlMessage`, … | AES-256-GCM + deflate-raw, v1 fallback |
| Transports | `BroadcastChannelTransport`, `HttpRelayTransport`, `ManualTransport`, `WebRTCTransport`, `MultiTransport` | Same-device / relay / QR chunking / P2P / fan-out |
| Vault | `unwrapVaultShare`, `isWrappedVault`, `summariseVaultShare` | WINBIT32 `.wult` v2 (wallet-kit-compatible); native `.vult` rejected until SDK lands |
| Ceremony | `loadVaultIntoSlot`, `startCeremony`, `ceremonyStatus`, `abortCeremony` | Process-local slots; sign parks at `pending_wasm` |
| Commands | `createCosignCommands()` | Session + vault + sign_* as bus/MCP tools |

## Commands

| Command | Custody | Returns |
| --- | --- | --- |
| `cosign_session_create` | none | `{ sessionId, relayUrl, qrPayload, deepLink }` |
| `cosign_invite_parse` | none | `{ kind, payload, sessionId?, relayUrl?, hasEncKey? }` |
| `cosign_vault_load` | cosign | `{ vaultId, summary }` |
| `cosign_vault_status` | cosign | summary for a vaultId (or most recent) |
| `cosign_sign_start` | cosign | ceremony record (`status: 'pending_wasm'` until WASM mounts) |
| `cosign_sign_status` | cosign | ceremony record |
| `cosign_sign_abort` | cosign | aborted ceremony record |

## Development

```bash
npm test        # vitest — payload, session, envelope, transports, vault, ceremony, commands
npm run typecheck
npm run build
```
