# @winbit32/wallet-bridge

Thin adapter: `@winbit32/wallet-kit`'s `createWalletKitToolDescriptors` → NT
`CommandDescriptor`s for the command bus / `nt-mcp`.

**Why:** ROADMAP "early, high value" wallet ops (scans, UTXOs, broadcast)
already exist as kit MCP descriptors. This package mounts them on the same
bus the desktop and Cosigner use — one handler, two callers — without
porting Money Manager or doritokit.

## Commands (from wallet-kit v0.2)

| Command | Notes |
| --- | --- |
| `zec_scan_start` / `_status` / `_cancel` | Orchard UFVK scan jobs |
| `zec_utxos` | Transparent UTXOs for an address |
| `zec_broadcast` | Broadcast signed raw tx hex (`custody: key`) |
| `xmr_scan_start` / `_status` / `_cancel` | Monero view-key scan jobs |

All are view-key / signed-hex only — they observe or relay, they never hold
spend keys.

## Usage

```ts
import { createCommandRegistry } from '@winbit32/command-bus';
import { createWalletCommands } from '@winbit32/wallet-bridge';

const bus = createCommandRegistry().registerAll(createWalletCommands());
// Or inject scanner clients in tests:
createWalletCommands({ zcash: { client: fakeZec }, monero: false });
```
