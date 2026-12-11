// Portreti tima: pravi varijante tačne veličine (192/480/960 px) pored originala u public/images/team/.
// Originali ostaju (izvor); loader u src/lib/media.ts bira varijantu po traženoj širini.
// Pokretanje: node scripts/optimize-team-images.mjs
import { readdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const dir = 'public/images/team';
const WIDTHS = [192, 480, 960];
for (const file of readdirSync(dir).filter((f) => /^[a-z0-9-]+\.webp$/.test(f) && !/-(192|480|960)\.webp$/.test(f))) {
  const base = path.join(dir, file);
  for (const w of WIDTHS) {
    const out = base.replace(/\.webp$/, `-${w}.webp`);
    const info = await sharp(base).resize({ width: w, withoutEnlargement: true }).webp({ quality: 80 }).toFile(out);
    console.log(out, `${info.width}×${info.height}`, `${Math.round(info.size / 1024)} KiB`);
  }
}
