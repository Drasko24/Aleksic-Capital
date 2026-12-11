// Faza 3: blur placeholder pri obradi (upload) i skripta za dopunu postojećih fotografija (blur + varijanta 640 px).
// Podrazumijevano samo izvještaj (dry-run); idempotentno; ne dira fotografije koje su već kompletne.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import sharp from 'sharp';
import * as schema from '@/db/schema';
import { parsePropertyInput } from '@/lib/admin/property-input';
import { createProperty } from '@/lib/server/admin-properties';
import { addPhoto } from '@/lib/server/admin-photos';
import { processImage, type ProcessedImage } from '@/lib/server/images';
import { backfillPhotos } from '@/data/backfill-photos';
import { testUrls } from '../db/guard';

const urls = testUrls();
const owner = postgres(urls.owner, { max: 1, connect_timeout: 5, onnotice: () => {} });
const app = postgres(urls.app, { max: 4, connect_timeout: 5, onnotice: () => {} });
const db = drizzle(app, { schema });
const ACTOR = 'p3-actor';
const TITLE = 'P3blur';
let root: string;
let img: ProcessedImage;

async function clean() {
  await owner`DELETE FROM audit_log WHERE actor_id = ${ACTOR}`;
  await owner`DELETE FROM property WHERE title LIKE ${TITLE + '%'}`;
}

beforeAll(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'ac-p3-'));
  process.env.UPLOADS_DIR = root;
  await clean();
  const jpeg = await sharp({ create: { width: 1500, height: 1000, channels: 3, background: { r: 200, g: 60, b: 40 } } }).jpeg().toBuffer();
  img = await processImage(jpeg);
});
afterAll(async () => {
  await clean();
  await owner.end();
  await app.end();
  rmSync(root, { recursive: true, force: true });
});

async function oneLegacyPhoto() {
  const parsed = parsePropertyInput({ title: TITLE, summary: 'Probni sažetak oglasa.', description: ['Opis.'], transaction: 'sale', kind: 'apartment', structure: 'studio', city: 'tivat', area: '40', amenities: [] }, { cities: ['tivat'], agents: [] });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  const p = await createProperty(db, ACTOR, parsed.value);
  if (!p.ok) throw new Error(p.message);
  const r = await addPhoto(db, ACTOR, p.id, crypto.randomUUID(), img);
  if (!r.ok) throw new Error(r.message);
  const [row] = await owner`SELECT id, storage_key, blur_data_url FROM property_image WHERE property_id = ${p.id}`;
  return { id: row!.id as string, key: row!.storage_key as string, blur: row!.blur_data_url as string | null };
}

describe('blur placeholder', () => {
  it('processImage pravi sićušan WebP (≤16 px) kao data URL', async () => {
    expect(img.blurDataUrl).toMatch(/^data:image\/webp;base64,/);
    const buf = Buffer.from(img.blurDataUrl.split(',')[1]!, 'base64');
    const meta = await sharp(buf).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBeLessThanOrEqual(16);
    expect(buf.length).toBeLessThan(2000);
  });

  it('upload upisuje blur u bazu', async () => {
    const p = await oneLegacyPhoto();
    expect(p.blur).toBe(img.blurDataUrl);
  });
});

describe('backfill-photos', () => {
  it('dry-run ništa ne piše; apply dopunjuje blur i varijantu 640; drugi prolaz ne nalazi ništa', async () => {
    const p = await oneLegacyPhoto();
    // Zatečeno stanje: bez blura i bez varijante 640 px.
    await owner`UPDATE property_image SET blur_data_url = NULL WHERE id = ${p.id}`;
    const f640 = path.join(root, `${p.key}-640.webp`);
    rmSync(f640);

    const dry = await backfillPhotos(db, { apply: false });
    expect(dry.blur.map((b) => b.id)).toContain(p.id);
    expect(dry.variants).toContainEqual({ key: p.key, width: 640 });
    expect(existsSync(f640)).toBe(false);
    expect((await owner`SELECT blur_data_url FROM property_image WHERE id = ${p.id}`)[0]!.blur_data_url).toBeNull();

    const applied = await backfillPhotos(db, { apply: true });
    expect(applied.blur.map((b) => b.id)).toContain(p.id);
    expect(existsSync(f640)).toBe(true);
    expect((await sharp(f640).metadata()).width).toBe(640);
    const blur = (await owner`SELECT blur_data_url FROM property_image WHERE id = ${p.id}`)[0]!.blur_data_url as string;
    expect(blur).toMatch(/^data:image\/webp;base64,/);

    const again = await backfillPhotos(db, { apply: true });
    expect(again.blur.map((b) => b.id)).not.toContain(p.id);
    expect(again.variants.filter((v) => v.key === p.key)).toEqual([]);
  });

  it('ne dira fotografiju koja je već kompletna', async () => {
    const p = await oneLegacyPhoto();
    const r = await backfillPhotos(db, { apply: true });
    expect(r.blur.map((b) => b.id)).not.toContain(p.id);
    expect(r.variants.filter((v) => v.key === p.key)).toEqual([]);
  });
});
