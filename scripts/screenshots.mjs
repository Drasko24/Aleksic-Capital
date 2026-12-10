/**
 * Captures full-page screenshots for visual QA.
 * Usage: node scripts/screenshots.mjs [baseUrl] [outDir] [pathFilter]
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const base = process.argv[2] ?? 'http://localhost:3100';
const out = process.argv[3] ?? 'screenshots';
const filter = process.argv[4];
const widths = (process.env.WIDTHS ?? '390,768,1024,1440,1920').split(',').map(Number);
const pages = [
  ['home', '/'],
  ['sale', '/prodaja'],
  ['rent', '/izdavanje'],
  ['detail', '/nekretnine/demo-jednosoban-stan-seljanovo-tivat'],
  ['about', '/o-nama'],
  ['contact', '/kontakt'],
  ['saved', '/sacuvano'],
].filter(([name]) => !filter || filter.split(',').includes(name));

fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const width of widths) {
  const context = await browser.newContext({ viewport: { width, height: width < 768 ? 844 : 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  for (const [name, path] of pages) {
    await page.goto(base + path, { waitUntil: 'networkidle' });
    // Trigger lazy images.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 60));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 0) console.log(`OVERFLOW ${name}@${width}: ${overflow}px`);
  }
  await context.close();
}
await browser.close();
console.log('done');
