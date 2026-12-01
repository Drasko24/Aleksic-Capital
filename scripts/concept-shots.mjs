/**
 * Viewport + full-page screenshots of the concept preview routes.
 * Usage: node scripts/concept-shots.mjs <baseUrl> <outDir> [a,b,c] [widths]
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const [base = 'http://localhost:3200', out = 'screenshots/concepts', only = 'a,b,c', w = '1440,1024,390'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const width of w.split(',').map(Number)) {
  const height = width < 768 ? 844 : width < 1200 ? 768 : 900;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  for (const c of only.split(',')) {
    await page.goto(`${base}/koncepti/${c}`, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 500) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 50));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${c}-${width}-viewport.png` });
    await page.screenshot({ path: `${out}/${c}-${width}-full.png`, fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 0) console.log(`OVERFLOW ${c}@${width}: ${overflow}px`);
  }
  await ctx.close();
}
await browser.close();
console.log('done');
