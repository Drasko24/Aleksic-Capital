import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { e2eUrls } from './tests/db/guard';

if (existsSync('.env')) process.loadEnvFile('.env');

// E2E ima SVOJU bazu (aleksic_capital_e2e). Guard pada odmah pri učitavanju konfiguracije ako URL nije lokalan,
// ne završava na _e2e ili je jednak dev/test bazi, pa Playwright ne može slučajno raditi nad DEV/PROD bazom.
const e2e = e2eUrls();

const port = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true } },
  ],
  // Priprema e2e bazu (guard → migrate → seed), pa gradi i služi iz vlastitog distDir-a (.next-e2e), nikad iz `.next`
  // dev servera; server se uvijek pokreće iznova. DATABASE_URL se postavlja samo za `next start` (e2e baza), dok
  // `.env` dev URL ostaje van dosega. UPLOADS_DIR je zaseban (data/uploads-e2e).
  webServer: {
    command: `node --conditions=react-server --import tsx scripts/e2e-prepare.ts && npx next build && DATABASE_URL="$E2E_DATABASE_URL" npx next start -p ${port}`,
    env: {
      NEXT_DIST_DIR: '.next-e2e',
      BETTER_AUTH_URL: `http://localhost:${port}`,
      E2E_DATABASE_URL: e2e.app,
      E2E_MIGRATE_DATABASE_URL: e2e.owner,
      UPLOADS_DIR: './data/uploads-e2e',
      HIBP_ENABLED: 'false',
    },
    port,
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
