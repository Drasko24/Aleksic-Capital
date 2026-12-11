// Scroll test: 390 px viewport, 4× CPU throttling, PerformanceObserver (long tasks > 50 ms, layout shift).
// Usage: node scripts/perf/scroll-test.mjs [baseUrl] [out.json]   (server must be a production build)
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const base = process.argv[2] ?? 'http://localhost:3200';
const out = process.argv[3];
const pages = [
  ['home', '/'],
  ['prodaja', '/prodaja'],
  ['izdavanje', '/izdavanje'],
];

const browser = await chromium.launch();
const results = [];
for (const [name, path] of pages) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__perf = { long: [], shifts: [], frames: [] };
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__perf.long.push({ d: Math.round(e.duration), t: Math.round(e.startTime) }))).observe({ type: 'longtask', buffered: true });
    new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.__perf.shifts.push({ v: e.value, t: Math.round(e.startTime) }); })).observe({ type: 'layout-shift', buffered: true });
  });
  const cdp = await ctx.newCDPSession(page);
  // Load phase under 4× throttling: long tasks while the page boots/hydrates.
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto(base + path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const load = await page.evaluate(() => ({ long: window.__perf.long.slice(), cls: +window.__perf.shifts.reduce((s, x) => s + x.v, 0).toFixed(4) }));
  await page.evaluate(() => { window.__perf.long.length = 0; window.__perf.shifts.length = 0; window.__scrollStart = performance.now(); });
  // Smooth scroll through the page in 120 px steps (one per frame), recording frame durations.
  const info = await page.evaluate(async () => {
    const step = 120;
    const max = document.documentElement.scrollHeight - innerHeight;
    let last = performance.now();
    const frames = [];
    await new Promise((resolve) => {
      let y = 0;
      const tick = () => {
        const now = performance.now();
        frames.push(now - last);
        last = now;
        y += step;
        scrollTo(0, y);
        if (y < max) requestAnimationFrame(tick);
        else setTimeout(resolve, 1200);
      };
      requestAnimationFrame(tick);
    });
    const sorted = frames.slice(1).sort((a, b) => a - b);
    return {
      height: document.documentElement.scrollHeight,
      frames: sorted.length,
      p50: Math.round(sorted[Math.floor(sorted.length * 0.5)]),
      p95: Math.round(sorted[Math.floor(sorted.length * 0.95)]),
      max: Math.round(sorted.at(-1)),
      over50: sorted.filter((f) => f > 50).length,
    };
  });
  const p = await page.evaluate(() => window.__perf);
  results.push({ page: name, load, ...info, longTasks: p.long, longTaskMax: Math.max(0, ...p.long.map((l) => l.d)), cls: +p.shifts.reduce((s, x) => s + x.v, 0).toFixed(4), shifts: p.shifts });
  await ctx.close();
}
await browser.close();
for (const r of results)
  console.log(`${r.page} [load: long tasks ${r.load.long.length}, max ${Math.max(0, ...r.load.long.map((l) => l.d))} ms, CLS ${r.load.cls}] scroll: height ${r.height}px, frames ${r.frames} (p50 ${r.p50} ms, p95 ${r.p95} ms, max ${r.max} ms, >50 ms: ${r.over50}), long tasks ${r.longTasks.length} (max ${r.longTaskMax} ms), CLS ${r.cls}`);
if (out) writeFileSync(out, JSON.stringify(results, null, 2));
