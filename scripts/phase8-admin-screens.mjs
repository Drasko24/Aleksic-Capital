// Snimci admina (prijavljen e2e owner) na 320/390/768/1024/1440/1920 + provjera horizontalnog preliva i linije „Deaktiviraj“.
// Upotreba: node scripts/phase8-admin-screens.mjs <baseUrl> <outDir>   (e2e baza je pripremljena sa scripts/e2e-prepare.ts)
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const [base, out] = process.argv.slice(2);
if (!base || !out) throw new Error('usage: <baseUrl> <outDir>');
mkdirSync(out, { recursive: true });
const sizes = [320, 390, 768, 1024, 1440, 1920];
const OWNER = { email: 'e2e-owner@e2e.invalid', password: 'Zlatna-Obala-7391-kvartal' };
const browser = await chromium.launch();

const login = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const lp = await login.newPage();
await lp.goto(base + '/prijava');
await lp.getByLabel('Email').fill(OWNER.email);
await lp.getByLabel('Lozinka').fill(OWNER.password);
await lp.getByRole('button', { name: 'Prijavi se' }).click();
await lp.waitForURL(/\/admin$/);
const state = await login.storageState();
const firstEdit = await lp.locator('a[href^="/admin/nekretnine/"]:not([href$="/nova"])').first().getAttribute('href');
await login.close();

const pages = [['prijava', '/prijava', false], ['oglasi', '/admin', true], ['nova', '/admin/nekretnine/nova', true], ['uredjivanje', firstEdit, true], ['tim', '/admin/tim', true], ['audit', '/admin/audit', true], ['nalog', '/admin/nalog', true]];
const report = [];
for (const w of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, storageState: state, reducedMotion: 'reduce', hasTouch: w < 768 });
  const page = await ctx.newPage();
  for (const [name, path, auth] of pages) {
    const c = auth ? ctx : await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
    const p = auth ? page : await c.newPage();
    await p.goto(base + path, { waitUntil: 'networkidle' });
    await p.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: true });
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const row = { name, w, overflow };
    if (name === 'tim') {
      const b = p.getByRole('button', { name: /^Deaktiviraj nalog:/ }).first();
      const s = p.getByRole('button', { name: 'Sačuvaj ulogu' }).first();
      if (await b.count()) {
        const [x, y] = [await b.boundingBox(), await s.boundingBox()];
        row.deactivate = { h: Math.round(x.height), sameLineAsSave: Math.abs(x.y + x.height / 2 - (y.y + y.height / 2)) < 8 };
      }
    }
    report.push(row);
    if (!auth) await c.close();
  }
  await ctx.close();
}
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
console.log(report.map((r) => `${r.name}-${r.w}: overflow=${r.overflow}${r.deactivate ? ` deaktiviraj h=${r.deactivate.h} istaLinija=${r.deactivate.sameLineAsSave}` : ''}`).join('\n'));
await browser.close();
