import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Resolve @winbit32/* to TypeScript source so tests run without a build step
// (mirrors the WINBIT32 jest moduleNameMapper for @winbit32/wallet-kit).
const pkg = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

// One test runner for every workspace package. Tests live beside the source
// they cover (packages/<pkg>/src/**/__tests__).
export default defineConfig({
	plugins: [react()],
	resolve: {
		alias: {
			'@winbit32/command-bus': pkg('./packages/command-bus/src/index.ts'),
			'@winbit32/sectools-core': pkg('./packages/sectools-core/src/index.ts'),
			'@winbit32/cosign-core': pkg('./packages/cosign-core/src/index.ts'),
			'@winbit32/wallet-bridge': pkg('./packages/wallet-bridge/src/index.ts'),
			'@winbit32/desktop': pkg('./packages/desktop/src/index.ts'),
		},
	},
	test: {
		include: ['packages/*/src/**/*.test.{ts,tsx}', 'apps/*/src/**/*.test.{ts,tsx}'],
		// Default to Node; React component suites opt into jsdom per-file with
		// a `// @vitest-environment jsdom` pragma.
		environment: 'node',
		clearMocks: true,
	},
});
