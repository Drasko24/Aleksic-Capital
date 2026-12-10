// Konfiguracija za PoC testove bezbjednosne recenzije (samo *_test baza, test storage). Pokretanje:
//   npx vitest run -c docs/security/poc/vitest.config.ts --reporter=dot
import { existsSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

if (existsSync('.env')) process.loadEnvFile('.env');
const root = path.resolve(__dirname, '../../..');
export default defineConfig({
  resolve: { alias: { '@': path.resolve(root, 'src'), 'server-only': path.resolve(root, 'tests/db/stubs/server-only.ts') } },
  test: {
    include: ['docs/security/poc/**/*.poc.ts'],
    globalSetup: [path.resolve(root, 'tests/global-setup.ts')],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 240_000,
  },
});
