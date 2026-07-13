/**
 * @fileoverview Adapt wallet-kit `KitToolDescriptor`s into NT
 * `CommandDescriptor`s. The shapes are deliberately identical for the
 * executable contract (name/title/description/params/handler); we only add
 * NT metadata (app, summary, custody).
 */

import type { CommandDescriptor, CommandParams } from '@winbit32/command-bus';
import {
	createWalletKitToolDescriptors,
	type KitToolDescriptor,
	type WalletKitMcpOptions,
} from '@winbit32/wallet-kit';

/** App id for the scanner tool family (headless today; thin UI later). */
export const WALLET_APP = 'wallet.exe';

const SUMMARY =
	'View-key Zcash/Monero scan jobs, transparent UTXOs and raw-tx broadcast — observe funds, never move them without a signed hex.';

/** Map one kit descriptor onto the command-bus contract. */
export const kitToolToCommand = (tool: KitToolDescriptor): CommandDescriptor => ({
	name: tool.name,
	title: tool.title,
	description: tool.description,
	params: tool.params as CommandParams,
	handler: (input) => tool.handler(input ?? {}),
	app: WALLET_APP,
	summary: SUMMARY,
	// View-key / broadcast-hex only — no share custody in this package.
	custody: tool.name === 'zec_broadcast' ? 'key' : 'none',
});

/**
 * Build the wallet-kit scanner command surface for the NT bus.
 * Options pass straight through to {@link createWalletKitToolDescriptors}
 * (inject clients in tests; set `zcash: false` / `monero: false` to drop a chain).
 */
export const createWalletCommands = (opts: WalletKitMcpOptions = {}): CommandDescriptor[] =>
	createWalletKitToolDescriptors(opts).map(kitToolToCommand);
