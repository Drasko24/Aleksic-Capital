/**
 * Converts the client's raster logo (black on white, docs/assets/raw/logo.png)
 * into a trimmed alpha mask: black pixels → opaque, white background →
 * transparent. The site renders it with CSS `mask-image`, so the logo can take
 * any colour (dark on light surfaces, white over the hero photograph).
 *
 * Usage: node scripts/prepare-logo.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const input = path.join(root, 'docs/assets/raw/logo.png');
const outDir = path.join(root, 'public/images/brand');
const output = path.join(outDir, 'logo-mask.png');
const TARGET_HEIGHT = 480; // ≥3× the largest rendered height (footer, ~120px)

// Luminance thresholds: at or below INK is fully opaque, at or above PAPER is
// fully transparent; the ramp in between keeps the antialiased edges smooth
// while removing JPEG-like noise from the white background.
const INK = 40;
const PAPER = 215;

const { data, info } = await sharp(input).greyscale().raw().toBuffer({ resolveWithObject: true });
const rgba = Buffer.alloc(info.width * info.height * 4);
for (let i = 0; i < info.width * info.height; i++) {
  const l = data[i * info.channels];
  const a = l <= INK ? 255 : l >= PAPER ? 0 : Math.round(((PAPER - l) / (PAPER - INK)) * 255);
  rgba[i * 4 + 3] = a; // RGB stays 0 (black); only alpha matters for the mask
}

const trimmed = await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } })
  .trim({ threshold: 1 })
  .png()
  .toBuffer();

// Small transparent margin so the mask's antialiased edges are never clipped.
const meta = await sharp(trimmed).metadata();
const pad = Math.round(meta.height * 0.01);

fs.mkdirSync(outDir, { recursive: true });
const result = await sharp(trimmed)
  .extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .resize({ height: TARGET_HEIGHT })
  .png({ compressionLevel: 9, palette: false })
  .toFile(output);

console.log(`logo-mask.png ${result.width}×${result.height} ${Math.round(result.size / 1024)} KB`);
