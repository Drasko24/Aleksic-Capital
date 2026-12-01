/**
 * Downloads the Unsplash photographs listed in scripts/image-manifest.json,
 * converts them to optimised WebP in public/images/ and writes provenance
 * metadata (author, source URL, dimensions) to scripts/image-provenance.json.
 *
 * Only photographs published under the Unsplash License (not Unsplash+) are accepted.
 * Usage: node scripts/fetch-images.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'scripts/image-manifest.json'), 'utf8'));
const outRoot = path.join(root, 'public/images');
const provenancePath = path.join(root, 'src/data/images/provenance.json');
const provenance = fs.existsSync(provenancePath) ? JSON.parse(fs.readFileSync(provenancePath, 'utf8')) : {};

const jobs = [];
for (const group of ['hero', 'editorial', 'locations', 'concepts']) {
  if (!manifest[group]) continue;
  for (const [file, id, width] of manifest[group]) jobs.push({ file, id, width });
}
for (const [listing, ids] of Object.entries(manifest.properties)) {
  ids.forEach((id, i) => jobs.push({ file: `properties/${listing}/${String(i + 1).padStart(2, '0')}.webp`, id, width: 1800 }));
}

const curl = (url) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return execFileSync('curl', ['-sfL', '--retry', '3', url], { maxBuffer: 2e8 });
    } catch (error) {
      if (attempt >= 4) throw error;
    }
  }
};

for (const job of jobs) {
  const target = path.join(outRoot, job.file);
  if (fs.existsSync(target) && provenance[job.file]) continue;
  const meta = JSON.parse(curl(`https://unsplash.com/napi/photos/${encodeURIComponent(job.id)}`).toString());
  if (meta.premium || meta.plus) throw new Error(`${job.id} is not under the free Unsplash License`);
  const raw = curl(`${meta.urls.raw}&w=${job.width}&q=90&fm=jpg`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const info = await sharp(raw).rotate().webp({ quality: 80, effort: 5 }).toFile(target);
  provenance[job.file] = {
    unsplashId: meta.id,
    source: meta.links.html,
    author: meta.user.name,
    authorProfile: meta.user.links.html,
    license: 'Unsplash License (https://unsplash.com/license)',
    location: meta.location?.name ?? null,
    description: meta.alt_description ?? null,
    width: info.width,
    height: info.height,
  };
  fs.writeFileSync(provenancePath, JSON.stringify(provenance, null, 2) + '\n');
  console.log('ok', job.file, info.width + 'x' + info.height, Math.round(info.size / 1024) + 'kB');
}
fs.writeFileSync(provenancePath, JSON.stringify(provenance, null, 2) + '\n');
console.log('done', Object.keys(provenance).length);
