import { defineConfig } from 'vitest/config';

// One test runner for every workspace package. Tests live beside the source
// they cover (packages/<pkg>/src/**/__tests__). Node environment — the
// kernel is framework-free; UI packages can opt into jsdom locally later.
export default defineConfig({
	test: {
		include: ['packages/*/src/**/*.test.ts'],
		environment: 'node',
		clearMocks: true,
	},
});
