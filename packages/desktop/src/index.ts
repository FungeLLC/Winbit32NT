/**
 * @fileoverview @winbit32/desktop — the Winbit32NT window system.
 *
 * Exports the framework-free window-state model, the typed app manifest
 * (bound to @winbit32/command-bus) and the React state layer (contexts +
 * isolated hooks). The WindowManager component and window chrome land next.
 */

export * from './windowState/index.js';
export * from './manifest/index.js';
export * from './state/index.js';
