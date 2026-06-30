# @winbit32/command-bus

The Winbit32NT **command kernel** — our "PowerShell moment".

Register an app capability **once** as a command (`name`, `title`,
`description`, a flat parameter spec, and a `handler`). The desktop UI runs
it for the human; an MCP agent runs it through the same handler. The GUI
becomes one caller of the command surface; the agent is another. One
implementation underneath.

- **Framework-free, zero runtime dependencies.** Embeddable anywhere.
- **MCP-compatible by construction.** `toToolDescriptors()` emits the exact
  same descriptor shape as [`@winbit32/wallet-kit`](https://www.npmjs.com/package/@winbit32/wallet-kit)'s
  `KitToolDescriptor`, which `winbit32MCP` already mounts via
  `registerWalletKitMcpTools` → `kitParamsToZodShape`. An app's command
  surface drops into the live MCP server with no host changes.
- **One validator, two transports.** The UI path and the agent path validate
  input the same way, so they can never diverge.

## Install

```bash
npm install @winbit32/command-bus
```

## The descriptor

```ts
import type { CommandDescriptor } from '@winbit32/command-bus';

const command: CommandDescriptor = {
	name: 'phrase_validate',          // unprefixed, snake_case, unique
	title: 'Validate seed phrase',
	description: 'Check a BIP-39 phrase (membership, length, checksum).',
	app: 'sectools.exe',              // groups commands per window (optional)
	params: {
		phrase: { type: 'string', description: 'space-separated words', required: true },
	},
	handler: ({ phrase }) => validateBip39(String(phrase)),
};
```

Parameters are a **flat map of primitives** (`string` | `number` |
`integer` | `boolean`), optionally enriched with `enum`, `minimum`,
`maximum` and `default`. This keeps a command 1:1-mappable to both a zod raw
shape and JSON Schema — richer shapes (arrays/objects) are a deliberate
non-goal for v1 so commands stay mountable by the deployed MCP server.

Optional NT metadata — `app`, `summary`, `example`, `custody`,
`agentExposed` — is carried for grouping, the AI titlebar button and custody
routing, and is stripped from the MCP descriptor.

## Run it from the UI

`execute()` never throws; it returns a discriminated result, which is what
React event handlers want:

```ts
import { createCommandRegistry } from '@winbit32/command-bus';

const bus = createCommandRegistry();
bus.register(command);

const result = await bus.execute('phrase_validate', { phrase });
if (result.ok) {
	show(result.value);
} else {
	toast(result.error.message); // { code, command, message }
}
```

## Mount it on an MCP server

`toToolDescriptors()` projects the registry into framework-free descriptors.
Mount them exactly like the wallet-kit tools (handlers validate input and
**throw** on failure, so the host's existing try/catch produces its error
envelope):

```ts
import { toToolDescriptors } from '@winbit32/command-bus';

for (const tool of toToolDescriptors(bus)) {
	server.registerTool(`winbit32_${tool.name}`, {
		title: tool.title,
		description: tool.description,
		inputSchema: kitParamsToZodShape(tool.params),
	}, async (input) => asContent(await tool.handler(input)));
}
```

Commands opt out of the agent surface with `agentExposed: false` (human-play
windows — Minesweeper, Paintbrush). Scope to one window's tools with
`toToolDescriptors(bus, { app: 'cosign.exe' })`.

## Custody

`custody` is metadata the kernel carries but does **not** enforce — hosts and
the UI use it to route:

- `none` — read-only / local; safe to run unattended.
- `cosign` — moves funds; must round-trip a human cosigner (QR / extension).
- `key` — needs raw key material supplied (the operator-risk path).

## API

| Export | Purpose |
| --- | --- |
| `createCommandRegistry()` | Make an isolated registry (no global singleton). |
| `registry.register(d)` / `registerAll(ds)` | Add commands (throws on bad descriptor / name clash). |
| `registry.has` / `get` / `list` / `size` | Inspect the registry. `list({ app, agentExposed })`. |
| `registry.execute(name, input?)` | Validate + run; resolves `{ ok, value }` or `{ ok, error }`. |
| `toToolDescriptors(registry, opts?)` | Project to MCP tool descriptors (`{ app, filter }`). |
| `assertCommandInput(name, input, params)` | The shared validator (throws). |
| `paramsToJsonSchema(params)` | Build a JSON Schema for docs / richer hosts. |

## Develop

From the monorepo root:

```bash
npm test         # vitest run (all packages)
npm run typecheck # tsc -b
npm run build     # emit dist/ for every package
```

## Licence

MIT.
