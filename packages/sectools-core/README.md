# @winbit32/sectools-core

Local, keyless **SecTools**: BIP-39 seed-phrase hygiene and Shamir secret
sharing, as pure functions **plus** ready-made [command-bus](../command-bus)
descriptors. Register the descriptors on a bus and each becomes both a desktop
UI action (via `run`) and an MCP tool (via `toToolDescriptors`) — **one handler,
two callers**.

The command names mirror the live winbit32MCP utility tools
(`phrase_validate`, `phrase_complete`, `phrase_generate`, `shamir_split`,
`shamir_combine`), so an agent gets the same surface locally that the hosted
server exposes as `winbit32_*`.

> Everything here is **local and offline**: inputs are processed in memory and
> returned; nothing is stored, logged or sent anywhere. These functions handle
> **secret material in flight** (phrases, key hex, Shamir shares) — run them
> yourself rather than trust a hosted instance.

## What's inside

| Area | Functions | Built on |
| --- | --- | --- |
| Phrase | `validatePhrase`, `completePhrase`, `generatePhrase` | [`@scure/bip39`](https://github.com/paulmillr/scure-bip39) |
| Shamir | `splitSecretHex`, `combineSecretShares`, `parseShares` | [`shamirs-secret-sharing`](https://github.com/jwerle/shamirs-secret-sharing) (GF(2⁸)) |
| Hex | `hexToBytes`, `bytesToHex`, `isHex`, `stripHexPrefix` | — |
| Commands | `createSecToolsCommands()` → the five `CommandDescriptor`s | `@winbit32/command-bus` |

Both crypto libraries are **pure JS and browser-safe** (`@scure/bip39` uses
`Uint8Array`; `shamirs-secret-sharing` ships its own `Buffer extends Uint8Array`
and a `globalThis.crypto.getRandomValues` CSPRNG), so this package runs
unchanged in the browser and in Node — no polyfills. Because it uses the **same**
Shamir library as the deployed server, shares are byte-compatible with
`winbit32_shamir_split` / `winbit32_shamir_combine`.

## Usage

```ts
import { createCommandRegistry, toToolDescriptors } from '@winbit32/command-bus';
import { createSecToolsCommands, validatePhrase } from '@winbit32/sectools-core';

// Call the pure function directly…
validatePhrase('legal winner thank year …'); // { valid, wordCount, … }

// …or register the commands and drive them from the UI and an MCP host alike.
const bus = createCommandRegistry();
bus.registerAll(createSecToolsCommands());

await bus.execute('shamir_split', { secretHex: 'deadbeef', shares: 5, threshold: 3 });
const tools = toToolDescriptors(bus); // mount these on an MCP server
```

### The five commands

| Command | Params | Returns |
| --- | --- | --- |
| `phrase_validate` | `phrase: string` | `{ valid, wordCount, lengthValid, invalidWords, expectedLengths? }` |
| `phrase_complete` | `partialPhrase: string` (11/14/17/20/23 words) | `{ candidates: string[], position }` |
| `phrase_generate` | `wordCount?: 12\|15\|18\|21\|24` (default 12) | `{ phrase, wordCount }` |
| `shamir_split` | `secretHex: string`, `shares: 2–255`, `threshold: 2–shares` | `{ shares: string[], threshold, shareCount }` |
| `shamir_combine` | `sharesText: string` (delimited) | `{ secretHex }` |

**Note on `shamir_combine`:** the command bus has no array parameter type in v1
(flat primitives keep every command 1:1-mountable on the MCP host), so where the
live MCP tool takes `shares: string[]`, this command takes `sharesText` — two or
more hex shares separated by spaces, commas or new lines. `parseShares()` is the
helper that normalises it.

## Development

Part of the [Winbit32NT](../../README.md) monorepo. From the repo root:

```bash
npm test        # vitest — phrase, shamir, hex, and the command round-trips
npm run typecheck
npm run build
```
