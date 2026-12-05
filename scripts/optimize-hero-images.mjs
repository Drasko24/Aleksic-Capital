/**
 * Builds the responsive homepage-hero photographs from the client originals.
 *
 *   node scripts/optimize-hero-images.mjs        (npm run images:hero)
 *
 * Input   docs/assets/raw/{horizontal,vertical}<n>.* and night<n>.* / night-vertical.* (night theme)
 *         — read only, never modified.  Pass base names to process only those (merged into the manifest).
 * Output  public/images/hero/<name>-<width>.{avif,webp}
 *         src/data/images/hero-manifest.json               — dimensions, widths, placeholder colour
 *
 * Widths are capped at the original width (no upscaling). Quality is deliberately
 * high because the photograph fills the whole first viewport.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const rawDir = path.join(root, 'docs/assets/raw');
const outDir = path.join(root, 'public/images/hero');
const manifestPath = path.join(root, 'src/data/images/hero-manifest.json');

// Landscape: tablets/laptops → 4K and high-density desktops (rendered width can exceed
// the viewport, because a wide photo is scaled to the viewport *height*).
// Portrait: phones and portrait tablets.
const WIDTHS = {
  horizontal: [1280, 1920, 2560, 3200, 3840, 4800],
  vertical: [640, 940, 1280, 1600],
};
const AVIF = { quality: 64, effort: 6, chromaSubsampling: '4:4:4' };
const WEBP = { quality: 86, effort: 6, smartSubsample: true };

fs.mkdirSync(outDir, { recursive: true });
const sources = fs
  .readdirSync(rawDir)
  .filter((f) => /^(horizontal\d+|vertical\d+|night\d+|night-vertical|night-vert|horizontal-night-final|night-horizontal-final|ajde molim te|pokusaj2222|day-horizontal|day-vertical|day-verical2)\.(jpe?g|png|tiff?|webp)$/i.test(f))
  .filter((f) => !process.argv[2] || process.argv.slice(2).includes(path.parse(f).name) || process.argv.slice(2).includes(path.parse(f).name.replace(/\s+/g, '-')))
  .sort();

const manifest = process.argv[2] && fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : {};
for (const file of sources) {
  const name = path.parse(file).name.replace(/\s+/g, '-'); // output names must be URL-safe
  const kind = /vert|verical/.test(name) ? 'vertical' : 'horizontal';
  const input = path.join(rawDir, file);
  const meta = await sharp(input).metadata();
  const widths = [...new Set([...WIDTHS[kind].filter((w) => w < meta.width), Math.min(meta.width, Math.max(...WIDTHS[kind]))])].sort((a, b) => a - b);

  // Average colour shown behind the photo while it decodes (no white flash).
  const { data } = await sharp(input).resize(1, 1, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const color = `#${[...data].map((v) => v.toString(16).padStart(2, '0')).join('')}`;

  const files = [];
  for (const w of widths) {
    const base = sharp(input).rotate().resize({ width: w, withoutEnlargement: true });
    for (const [format, options] of [['avif', AVIF], ['webp', WEBP]]) {
      const out = path.join(outDir, `${name}-${w}.${format}`);
      const info = await base.clone()[format](options).toFile(out);
      files.push({ file: path.relative(path.join(root, 'public'), out), width: info.width, height: info.height, bytes: info.size });
    }
  }
  manifest[name] = {
    source: path.relative(root, input),
    sourceBytes: fs.statSync(input).size,
    width: meta.width,
    height: meta.height,
    color,
    widths,
    files,
  };
  console.log(name, `${meta.width}×${meta.height}`, widths.join(', '), color);
}

fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote ${path.relative(root, manifestPath)}`);
