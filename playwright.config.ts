import { defineConfig, devices } from '@playwright/test';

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
  // Gradi i služi iz vlastitog distDir-a (.next-e2e), nikad iz .next dev servera; server se uvijek pokreće iznova.
  webServer: {
    command: `npx next build && npx next start -p ${port}`,
    env: { NEXT_DIST_DIR: '.next-e2e', BETTER_AUTH_URL: `http://localhost:${port}` },
    port,
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
