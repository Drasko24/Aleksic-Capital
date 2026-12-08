// Razlika snimaka prije/poslije van pravougaonika fotografija (<img>). Upotreba: node scripts/phase3-pixeldiff.mjs <baseUrl> <beforeDir> <afterDir>
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const [base, beforeDir, afterDir] = process.argv.slice(2);
const pages = [
  ['pocetna', '/'], ['prodaja', '/prodaja'], ['izdavanje', '/izdavanje'],
  ['detalj-prodaja', '/nekretnine/demo-dvosoban-stan-becici'],
  ['detalj-izdavanje', '/nekretnine/demo-jednosoban-stan-izdavanje-preko-morace'], ['sacuvano', '/sacuvano'],
];
const browser = await chromium.launch();
for (const w of (process.env.SIZES ?? '390,1440').split(',').map(Number)) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => localStorage.setItem('ac:saved-properties:v1', JSON.stringify(['demo-02', 'demo-11'])));
  const page = await ctx.newPage();
  for (const [name, path] of pages) {
    await page.goto(base + path, { waitUntil: 'networkidle' });
    await page.evaluate(() => { const s = new CSSStyleSheet(); s.replaceSync('*{animation:none!important;transition:none!important}'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; }); // CSSOM (ne krši CSP)
    const rects = await page.evaluate(() =>
      [...document.images].map((i) => { const r = i.getBoundingClientRect(); return [r.left + scrollX, r.top + scrollY, r.width, r.height]; }));
    const [a, b] = await Promise.all([`${beforeDir}/${name}-${w}.png`, `${afterDir}/${name}-${w}.png`].map((f) => sharp(f).ensureAlpha().raw().toBuffer({ resolveWithObject: true })));
    if (a.info.width !== b.info.width || a.info.height !== b.info.height) { console.log(name, w, 'DIMENZIJE RAZLIČITE', a.info.height, b.info.height); continue; }
    const { width: W, height: H } = a.info;
    const inPhoto = new Uint8Array(W * H);
    for (const [x, y, rw, rh] of rects) for (let yy = Math.max(0, Math.floor(y) - 1); yy < Math.min(H, Math.ceil(y + rh) + 1); yy++) for (let xx = Math.max(0, Math.floor(x) - 1); xx < Math.min(W, Math.ceil(x + rw) + 1); xx++) inPhoto[yy * W + xx] = 1;
    let outside = 0, photo = 0; let minY = Infinity, maxY = -1;
    for (let p = 0; p < W * H; p++) {
      let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(a.data[p * 4 + c] - b.data[p * 4 + c]));
      if (d > 12) { if (inPhoto[p]) photo++; else { outside++; const yy = Math.floor(p / W); minY = Math.min(minY, yy); maxY = Math.max(maxY, yy); } }
    }
    console.log(`${name}-${w}: van fotografija ${outside} px (${((100 * outside) / (W * H)).toFixed(3)} %)${outside ? ` y ${minY}–${maxY}` : ''}; u fotografijama ${photo} px`);
  }
  await ctx.close();
}
await browser.close();
