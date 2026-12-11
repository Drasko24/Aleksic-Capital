// Screenshots for visual regression: node scripts/perf/shots.mjs <baseUrl> <outDir>
// Home full page at 320/390/768/1440 (day + night), header states (top / scrolled) on home and /prodaja at 390/1440.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const [base = 'http://localhost:3200', out = 'shots'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();

async function open(width, height, path, theme = 'day') {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 768, isMobile: width < 768 });
  await ctx.addInitScript((t) => { try { localStorage.setItem('ac:theme:v1', t); } catch {} }, theme);
  const page = await ctx.newPage();
  await page.goto(base + path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  return { ctx, page };
}
async function loadAll(page) {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 500) { await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(120); }
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(900);
}

for (const [w, h] of [[320, 640], [390, 844], [768, 1024], [1440, 900]]) {
  for (const theme of ['day', 'night']) {
    const { ctx, page } = await open(w, h, '/', theme);
    await loadAll(page);
    await page.screenshot({ path: `${out}/home-${w}-${theme}.png`, fullPage: true });
    await ctx.close();
  }
}
for (const [w, h] of [[390, 844], [1440, 900]]) {
  for (const [name, path] of [['home', '/'], ['prodaja', '/prodaja']]) {
    const { ctx, page } = await open(w, h, path);
    await page.screenshot({ path: `${out}/header-${name}-${w}-top.png`, clip: { x: 0, y: 0, width: w, height: 160 } });
    await page.evaluate(() => scrollTo(0, 400));
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/header-${name}-${w}-scrolled.png`, clip: { x: 0, y: 0, width: w, height: 160 } });
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/header-${name}-${w}-back.png`, clip: { x: 0, y: 0, width: w, height: 160 } });
    await ctx.close();
  }
}
await browser.close();
