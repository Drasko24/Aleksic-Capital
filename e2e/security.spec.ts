// Faza 8: CSP u pravom browseru (produkcijski build): nijedan prekršaj politike, nijedna hydration greška, stranice su
// interaktivne (React je hydrirao), na javnom dijelu i u adminu, u 1440 i 390 px.
import { expect, test, type Page } from '@playwright/test';

const STORAGE = 'data/e2e-auth/owner.json';
const PUBLIC = ['/', '/prodaja', '/izdavanje', '/nekretnine', '/nekretnine/demo-dvosoban-stan-becici', '/o-nama', '/kontakt', '/sacuvano', '/prijava', '/zaboravljena-lozinka'];
const ADMIN = ['/admin', '/admin/nekretnine/nova', '/admin/tim', '/admin/audit', '/admin/nalog'];

async function watch(page: Page) {
  const problems: string[] = [];
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile ?? ''}`));
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message.slice(0, 200)}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') {
      const t = m.text();
      if (/Content Security Policy|Refused to|[Hh]ydrat|did not match/.test(t)) problems.push(`console: ${t.slice(0, 300)}`);
    }
  });
  return problems;
}
const violations = (page: Page) => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
const hydrated = (page: Page) => page.evaluate(() => [...document.querySelectorAll('body *')].some((el) => Object.keys(el).some((k) => k.startsWith('__reactProps$') || k.startsWith('__reactFiber$'))));

for (const [label, size] of [['1440', { width: 1440, height: 900 }], ['390', { width: 390, height: 844 }]] as const) {
  test(`javni dio bez CSP prekršaja i hydration grešaka (${label})`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: size });
    const page = await ctx.newPage();
    const problems = await watch(page);
    for (const path of PUBLIC) {
      const res = await page.goto(path, { waitUntil: 'networkidle' });
      expect(res?.status(), path).toBe(200);
      expect(res?.headers()['content-security-policy'], path).toContain("script-src 'self' 'unsafe-inline'");
      expect(await hydrated(page), `${path}: React nije hydrirao`).toBe(true);
      expect(await violations(page), path).toEqual([]);
    }
    // interaktivnost poslije hydration-a: tema se mijenja klikom (client komponenta + inline init skripta)
    await page.goto('/', { waitUntil: 'networkidle' });
    const toggle = page.getByRole('button', { name: /Uključi (noćni|dnevni) prikaz/ }).first();
    if (await toggle.isVisible().catch(() => false)) {
      const before = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
      await toggle.click();
      expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme'))).not.toBe(before);
    }
    expect(problems).toEqual([]);
    await ctx.close();
  });

  test(`admin bez CSP prekršaja i hydration grešaka (${label})`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: size, storageState: STORAGE });
    const page = await ctx.newPage();
    const problems = await watch(page);
    for (const path of ADMIN) {
      const res = await page.goto(path, { waitUntil: 'networkidle' });
      expect(res?.status(), path).toBe(200);
      const csp = res?.headers()['content-security-policy'] ?? '';
      expect(csp, path).toMatch(/script-src 'self' 'nonce-/);
      expect(csp.split(';').find((d) => d.trim().startsWith('script-src')), path).not.toContain("'unsafe-inline'"); // style-src-attr je namjerno 'unsafe-inline'
      expect(await hydrated(page), `${path}: React nije hydrirao`).toBe(true);
      expect(await violations(page), path).toEqual([]);
    }
    // interaktivnost admina: forma novog oglasa reaguje na unos (client komponenta)
    await page.goto('/admin/nekretnine/nova', { waitUntil: 'networkidle' });
    const title = page.getByLabel('Naslov', { exact: true });
    await title.fill('CSP provjera');
    await expect(title).toHaveValue('CSP provjera');
    expect(problems).toEqual([]);
    await ctx.close();
  });
}
