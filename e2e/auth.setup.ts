// Jedna prijava preko UI-ja NA MOBILNOM viewportu (390 px, touch); stanje sesije koristi admin-flow.spec.ts u oba projekta.
// Jedna prijava umjesto više drži test unutar limita prijava po IP-u (5 po minuti).
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test as setup } from '@playwright/test';

export const STORAGE = 'data/e2e-auth/owner.json';
const OWNER = { email: 'e2e-owner@e2e.invalid', password: 'Zlatna-Obala-7391-kvartal' };

setup.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

setup('prijava osoblja na mobilnom viewportu', async ({ page }) => {
  await page.goto('/prijava');
  await page.getByLabel('Email').fill(OWNER.email);
  await page.getByLabel('Lozinka').fill(OWNER.password);
  await page.getByRole('button', { name: 'Prijavi se' }).tap();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Oglasi' })).toBeVisible();
  mkdirSync(path.dirname(STORAGE), { recursive: true });
  await page.context().storageState({ path: STORAGE });
});
