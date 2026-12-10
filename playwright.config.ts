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
    // Jedna prijava (UI, mobilni viewport) → stanje sesije za admin-flow.spec.ts.
    { name: 'setup', testMatch: /auth\.setup\.ts/, use: { ...devices['Desktop Chrome'] } },
    { name: 'desktop', testIgnore: [/auth\.setup\.ts/, /admin-flow\.spec\.ts/, /upload-queue\.spec\.ts/, /team-flow\.spec\.ts/, /security\.spec\.ts/], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', testIgnore: [/auth\.setup\.ts/, /admin-flow\.spec\.ts/, /upload-queue\.spec\.ts/, /team-flow\.spec\.ts/, /security\.spec\.ts/], use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true } },
    // Admin tok objavljuje i arhivira oglase u zajedničkoj e2e bazi, pa se izvršava TEK kad završe ostali projekti
    // (javni specovi tvrde brojeve objavljenih oglasa). Dva viewporta idu paralelno jer rade na svojim oglasima.
    { name: 'desktop-flow', testMatch: /admin-flow\.spec\.ts/, dependencies: ['setup', 'desktop', 'mobile'], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile-flow', testMatch: /admin-flow\.spec\.ts/, dependencies: ['setup', 'desktop', 'mobile'], use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true } },
    // Red obrade u browseru (Chromium i WebKit): kao admin-flow, tek poslije javnih specova; serijski da pritisak ne kvari drugi projekat.
    { name: 'upload-chromium', testMatch: /upload-queue\.spec\.ts/, dependencies: ['setup', 'desktop', 'mobile', 'desktop-flow', 'mobile-flow'], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'upload-webkit', testMatch: /upload-queue\.spec\.ts/, dependencies: ['upload-chromium'], use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } } },
    // Tim (pozivnica, deaktivacija, reset, audit): dva viewporta, svaki sa svojim članom; poslije admin toka i uploada.
    { name: 'team-desktop', testMatch: /team-flow\.spec\.ts/, dependencies: ['upload-webkit'], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'team-mobile', testMatch: /team-flow\.spec\.ts/, dependencies: ['upload-webkit'], use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true } },
    // CSP u browseru (javni dio i admin): poslije timskog toka, jer admin stranice traže prijavljenog owner-a.
    { name: 'security', testMatch: /security\.spec\.ts/, dependencies: ['team-desktop', 'team-mobile'], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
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
      AUDIT_VIEWER_EMAIL: 'e2e-owner@e2e.invalid', // stranicu Audit vidi samo jedan vlasnik (E2E_OWNER_EMAIL)
      TRUSTED_PROXIES: '127.0.0.1,::1', // IP za rate limit iz X-Forwarded-For (testovi šalju zasebnu adresu po kontekstu)
      AC_ALLOW_LOCAL_SMTP: '1', // lokalni test produkcijskog builda (start-guard SMTP-a)
    },
    port,
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
