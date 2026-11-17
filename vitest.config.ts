import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/**/*.spec.ts', 'apps/**/*.test.ts', 'apps/**/*.spec.ts'],
    exclude: ['tests/e2e/**', '**/node_modules/**'],
    passWithNoTests: false,
  },
});
