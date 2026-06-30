/**
 * @fileoverview @winbit32/desktop — the Winbit32NT window system.
 *
 * Exports the framework-free window-state model, the typed app manifest
 * (bound to @winbit32/command-bus), the React state layer (contexts +
 * isolated hooks), the open-window event bridge and the WindowManager brain
 * (`useWindowManager`). The presentational window chrome lands next.
 */

export * from './windowState/index.js';
export * from './manifest/index.js';
export * from './state/index.js';
export * from './events/index.js';
export * from './shell/index.js';
