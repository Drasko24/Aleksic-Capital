// Snimci javnog sajta + sažetak strukture (broj elemenata, tekst) za regresiju faze 3.
// Upotreba: node scripts/phase3-screenshots.mjs <baseUrl> <outDir>
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const [base, out] = process.argv.slice(2);
if (!base || !out) throw new Error('usage: <baseUrl> <outDir>');
mkdirSync(out, { recursive: true });

const pages = [
  ['pocetna', '/'],
  ['prodaja', '/prodaja'],
  ['izdavanje', '/izdavanje'],
  ['detalj-prodaja', '/nekretnine/demo-dvosoban-stan-becici'],
  ['detalj-izdavanje', '/nekretnine/demo-jednosoban-stan-izdavanje-preko-morace'],
  ['sacuvano', '/sacuvano'],
];
const sizes = (process.env.SIZES ?? '390,1440').split(',').map(Number);
const summary = {};
const browser = await chromium.launch();
for (const w of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => {
    localStorage.setItem('ac:saved-properties:v1', JSON.stringify(['demo-02', 'demo-11']));
  });
  const page = await ctx.newPage();
  for (const [name, path] of pages) {
    await page.goto(base + path, { waitUntil: 'networkidle' });
    await page.evaluate(() => { const s = new CSSStyleSheet(); s.replaceSync('*{animation:none!important;transition:none!important}'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; }); // CSSOM (ne krši CSP)
    // Scroll kroz stranicu da se učitaju lazy fotografije.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 60));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => [...document.images].forEach((i) => (i.loading = 'eager')));
    await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 8000 }).catch(() => console.warn('  (neke slike nisu učitane):', path));
    await page.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: true });
    summary[`${name}-${w}`] = await page.evaluate(() => {
      const text = document.body.innerText;
      return {
        elements: document.body.querySelectorAll('*').length,
        images: document.images.length,
        links: document.links.length,
        textLength: text.length,
        text,
        height: document.documentElement.scrollHeight,
      };
    });
  }
  await ctx.close();
}
await browser.close();
for (const v of Object.values(summary)) v.textHash = createHash('sha256').update(v.text).digest('hex').slice(0, 12);
writeFileSync(`${out}/summary.json`, JSON.stringify(summary, null, 1));
console.log(Object.entries(summary).map(([k, v]) => `${k} el=${v.elements} img=${v.images} a=${v.links} h=${v.height} t=${v.textHash}`).join('\n'));
