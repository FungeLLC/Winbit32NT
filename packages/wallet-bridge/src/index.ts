/**
 * @fileoverview @winbit32/wallet-bridge — mount wallet-kit scanner tools on
 * the NT command bus. ROADMAP Track B / early high-value: balances, addresses
 * and scans as agent tools without porting Money Manager.
 */

export { createWalletCommands, kitToolToCommand, WALLET_APP } from './commands.js';
