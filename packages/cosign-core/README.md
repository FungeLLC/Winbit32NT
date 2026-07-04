# @winbit32/cosign-core

The **keyless protocol core of the Winbit32 Cosigner**: WB32COSIGN session
invitations, the encrypted message envelope, and the pluggable transport
layer, plus ready-made [command-bus](../command-bus) descriptors for the
session plane. React-free, browser **and** Node ≥ 18 (headless-capable), and
**wire-compatible with the deployed cosigner** at
[winbit32.com/cosign](https://winbit32.com/cosign.html) — payloads,
envelopes and relay calls interoperate both ways.

This is **phase 1** of the Cosigner port: everything *around* the MPC —
session identity, crypto envelope, message delivery. The MPC signing rounds
themselves (DKLS / Schnorr / FROST via WASM) and vault-share handling are a
later phase; they bring heavy dependencies and real custody weight, and the
session plane is useful without them.

> **Custody note:** nothing in this package touches key material. The only
> secret in flight is the per-session AES key that encrypts messages so the
> relay sees ciphertext only.

## What's inside

| Area | Exports | Notes |
| --- | --- | --- |
| Payload | `extractCosignPayload`, `matchesCosignPrefix`, `classifyCosignPayload`, `unwrapCosignUrl` | Normalises QR scans, pasted/imported bodies (`#` comment headers stripped) and deep links; URL-wrapped payloads (`…/cosign.html[?skin=…]#WB32COSIGN:…`) unwrap to the bare wire line; classifies every WB32 family (`WB32COSIGN`/`WB32DKG`/`WB32MDKG`/`WB32XMR`/`vultisig://`/URL) |
| Session | `createCosignSession`, `generateCosignQR`, `parseCosignQR`, `cosignDeepLink` | The `WB32COSIGN:1:<session>:<encKey>[:<relay>]` codec — the compatibility contract with the deployed cosigner. `parseCosignQR` accepts bare and URL-wrapped payloads; `cosignDeepLink(payload, appUrl?, skin?)` mints the URL form (`skin: 'purse'` = the pink Friendship-Locket chrome on the hosted page, no skin = Minesweeper) |
| Envelope | `importEncKey`, `sealControlMessage`, `openControlMessage`, `sendControlMessage`, `receiveControlMessages` | v2 wire format: `base64(AES-256-GCM(deflate-raw([tag][payload])))`, with the v1 (uncompressed JSON) fallback on open; the `mpc` tag carries raw MPC bytes to halve QR sizes |
| Transports | `BroadcastChannelTransport`, `HttpRelayTransport`, `ManualTransport`, `WebRTCTransport`, `MultiTransport`, `createDefaultTransports` | Same-device / HTTP relay (429-aware backoff) / air-gapped QR chunking (`M:{part}:{total}:` frames) / P2P data channel / fan-out. Degrades gracefully where WebRTC is absent (Node) |
| Commands | `createCosignCommands()` → `cosign_session_create`, `cosign_invite_parse` | The phase-1 session plane as bus commands — desktop UI actions **and** MCP tools, one handler |

Built entirely on platform primitives — WebCrypto (`crypto.subtle`),
`CompressionStream`/`DecompressionStream`, `BroadcastChannel`, `fetch` — all
native in modern browsers **and** Node ≥ 18, so there are no runtime
dependencies and no polyfills.

## Usage

```ts
import {
	createCosignSession,
	cosignDeepLink,
	importEncKey,
	createDefaultTransports,
	sendControlMessage,
	receiveControlMessages,
} from '@winbit32/cosign-core';

// Initiator: mint a session and share the QR / deep link.
const { params, qrPayload } = createCosignSession('https://cosign.winbit32.com');
console.log(qrPayload);              // WB32COSIGN:1:<uuid>:<hex key>:https://…
console.log(cosignDeepLink(qrPayload)); // https://winbit32.com/cosign.html#WB32COSIGN:…

// Both sides: same key, encrypted messages over whatever pipe exists.
const key = await importEncKey(params.encKeyHex);
const transport = createDefaultTransports(params.sessionId, params.relayUrl, 'init');
await sendControlMessage(transport, 'init', 'cosign', key, { type: 'join', partyId: 'p1', keyId: 'k1' });
const inbox = await receiveControlMessages(transport, 'init', key);
transport.close();
```

### The commands

| Command | Params | Returns |
| --- | --- | --- |
| `cosign_session_create` | `relayUrl?` (default: the public relay; `''` = local-only), `appUrl?` | `{ sessionId, relayUrl, qrPayload, deepLink }` |
| `cosign_invite_parse` | `payload` (QR text, file body or deep link) | `{ kind, payload, sessionId?, relayUrl?, hasEncKey? }` |

Both are `custody: 'none'` — session identity only, no keys, no funds.

## Development

Part of the [Winbit32NT](../../README.md) monorepo. From the repo root:

```bash
npm test        # vitest — payload, session codec, envelope (incl. v1 interop), transports, commands
npm run typecheck
npm run build
```
