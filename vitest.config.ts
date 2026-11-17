import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    maxWorkers: 2,
    hookTimeout: 60000,
    include: ['tests/**/*.test.ts', 'tests/**/*.spec.ts', 'apps/**/*.test.ts', 'apps/**/*.spec.ts'],
    exclude: ['tests/e2e/**', '**/node_modules/**'],
    passWithNoTests: false,
  },
});
