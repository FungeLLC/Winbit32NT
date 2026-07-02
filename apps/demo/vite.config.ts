import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Resolve the workspace packages to their TypeScript source so the demo runs
// (and hot-reloads) against the live packages with no build step. The CSS
// sub-path alias is listed first so it wins over the package-root alias.
const at = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

export default defineConfig({
	plugins: [react()],
	resolve: {
		alias: [
			{ find: '@winbit32/desktop/desktop.css', replacement: at('../../packages/desktop/src/styles/desktop.css') },
			{ find: '@winbit32/desktop', replacement: at('../../packages/desktop/src/index.ts') },
			{ find: '@winbit32/command-bus', replacement: at('../../packages/command-bus/src/index.ts') },
			{ find: '@winbit32/sectools-core', replacement: at('../../packages/sectools-core/src/index.ts') },
			{ find: '@winbit32/cosign-core', replacement: at('../../packages/cosign-core/src/index.ts') },
		],
	},
});
