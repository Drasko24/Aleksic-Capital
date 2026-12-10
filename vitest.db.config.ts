import { existsSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

if (existsSync('.env')) process.loadEnvFile('.env');

// Testovi koji traže lokalni Postgres (docker compose up -d). Samo protiv *_test baze (tests/db/guard.ts).
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      'server-only': path.resolve(__dirname, 'tests/db/stubs/server-only.ts'),
    },
  },
  test: {
    include: ['tests/db/**/*.test.ts', 'tests/server/**/*.test.ts', 'tests/auth/**/*.test.ts', 'tests/admin/**/*.test.ts', 'tests/security/**/*.test.ts'],
    globalSetup: ['tests/global-setup.ts'],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
