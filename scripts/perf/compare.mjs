// node scripts/perf/compare.mjs <beforeDir> <afterDir> — pixel difference per PNG (channel delta > 8 counts as different).
import { readdirSync, existsSync } from 'node:fs';
import sharp from 'sharp';

const [a, b] = process.argv.slice(2);
for (const f of readdirSync(a).filter((n) => n.endsWith('.png')).sort()) {
  if (!existsSync(`${b}/${f}`)) { console.log(f, 'MISSING'); continue; }
  const [x, y] = await Promise.all([sharp(`${a}/${f}`).raw().toBuffer({ resolveWithObject: true }), sharp(`${b}/${f}`).raw().toBuffer({ resolveWithObject: true })]);
  if (x.info.width !== y.info.width || x.info.height !== y.info.height) { console.log(f, `SIZE ${x.info.width}x${x.info.height} → ${y.info.width}x${y.info.height}`); continue; }
  const ch = x.info.channels; let diff = 0, minY = Infinity, maxY = -1;
  for (let i = 0; i < x.data.length; i += ch) {
    if (Math.abs(x.data[i] - y.data[i]) > 8 || Math.abs(x.data[i + 1] - y.data[i + 1]) > 8 || Math.abs(x.data[i + 2] - y.data[i + 2]) > 8) {
      diff++; const row = Math.floor(i / ch / x.info.width); if (row < minY) minY = row; if (row > maxY) maxY = row;
    }
  }
  console.log(f.padEnd(34), diff === 0 ? 'identical' : `${diff} px differ (rows ${minY}–${maxY})`);
}
