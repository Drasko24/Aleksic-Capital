// Lighthouse (mobile, simulated slow 4G) median of N runs: node scripts/perf/lighthouse.mjs <baseUrl> <outJson> <runs> <path...>
// Needs `lighthouse` (install outside the project: npm install --prefix <dir> lighthouse; LH_BIN=<dir>/node_modules/.bin/lighthouse)
// and Chrome (CHROME_PATH). The server must be a production build.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

const [base, out, runsArg, ...paths] = process.argv.slice(2);
const runs = Number(runsArg);
const bin = process.env.LH_BIN ?? 'lighthouse';
const dir = mkdtempSync(`${tmpdir()}/lh-`);
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const result = {};
for (const path of paths) {
  const rows = [];
  for (let i = 0; i < runs; i++) {
    const file = `${dir}/r.json`;
    execFileSync(bin, [base + path, '--preset=perf', '--form-factor=mobile', '--throttling-method=simulate', '--only-categories=performance', '--chrome-flags=--headless=new', '--output=json', `--output-path=${file}`, '--quiet'], { stdio: 'ignore' });
    const r = JSON.parse(readFileSync(file));
    const a = r.audits;
    rows.push({ perf: Math.round(r.categories.performance.score * 100), lcp: a['largest-contentful-paint'].numericValue, cls: a['cumulative-layout-shift'].numericValue, tbt: a['total-blocking-time'].numericValue, fcp: a['first-contentful-paint'].numericValue, bytes: a['total-byte-weight'].numericValue });
  }
  const m = Object.fromEntries(Object.keys(rows[0]).map((k) => [k, median(rows.map((r) => r[k]))]));
  result[path] = { ...m, runs: rows.map((r) => r.perf) };
  console.log(`${path}: perf ${m.perf} (runs ${rows.map((r) => r.perf).join('/')}) LCP ${(m.lcp / 1000).toFixed(2)} s, CLS ${m.cls.toFixed(3)}, TBT ${Math.round(m.tbt)} ms, FCP ${(m.fcp / 1000).toFixed(2)} s, ${Math.round(m.bytes / 1024)} KiB`);
}
writeFileSync(out, JSON.stringify(result, null, 2));
