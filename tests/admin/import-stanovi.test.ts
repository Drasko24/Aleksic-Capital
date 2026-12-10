// Uvoz stvarnih stanova i arhiviranje demo oglasa nad *_test bazom, sa pravim fajlovima u privremenom UPLOADS_DIR.
// Pokriva: idempotentnost, objava / nacrt + razlog / odbijanje, fotografije (HEIC, oštećena), najviše 6 istaknutih,
// dry-run bez upisa, audit bez ličnih podataka, invalidaciju keša, archive-demo (katalog i detalj), guard baze.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/db/schema';
import { archiveDemo } from '@/data/archive-demo';
import { importStanovi, replacePhotos, slugFor, uploadIdFor, type ImportItem, type ImportSpec } from '@/data/import-stanovi';
import { getPublishedPropertyBySlug, listPublishedIndex } from '@/data/public-queries';
import { seedDemo } from '@/data/seed-demo';
import { parseMode, resolveTarget } from '../../scripts/lib/target-db';
import { testUrls } from '../db/guard';

const urls = testUrls();
const owner = postgres(urls.owner, { max: 1, connect_timeout: 5, onnotice: () => {} });
const app = postgres(urls.app, { max: 4, connect_timeout: 5, onnotice: () => {} });
const db = drizzle(app, { schema });

const root = mkdtempSync(path.join(tmpdir(), 'ac-p5-'));
const uploads = path.join(root, 'uploads');
const photos = path.join(root, 'photos');
mkdirSync(uploads);
mkdirSync(photos);
process.env.UPLOADS_DIR = uploads;
const startedAt = new Date();

const countFiles = (dir: string): number => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? countFiles(path.join(dir, e.name)) : 1), 0) : 0);

async function jpeg(name: string, hue: number, width = 1200, height = 800): Promise<string> {
  const file = path.join(photos, name);
  await sharp({ create: { width, height, channels: 3, background: { r: hue, g: 120, b: 160 } } }).jpeg().toFile(file);
  return file;
}

const spec = (n: number, over: Partial<ImportSpec> = {}): ImportSpec => ({
  folder: `P5IMP${n}`,
  title: `P5imp probni stan ${n}`,
  summary: 'Probni stan.',
  description: ['Probni opis.'],
  kind: 'apartment',
  structure: 'one-bedroom',
  district: 'Pobrežje',
  priceEur: 400 + n,
  area: 40 + n,
  amenities: ['elevator'],
  ...over,
});
const item = (s: ImportSpec, photoFiles: string[], featured = false): ImportItem => ({ spec: s, city: 'podgorica', photoFiles, featured });

const noop = () => {};
const rowsOf = () => owner`SELECT id, slug, publication, featured FROM property WHERE slug LIKE 'p5imp-%' ORDER BY slug`;
const imagesOf = () => owner`SELECT i.storage_key FROM property_image i JOIN property p ON p.id = i.property_id WHERE p.slug LIKE 'p5imp-%'`;

async function clean() {
  const ids = (await owner`SELECT id FROM property WHERE slug LIKE 'p5imp-%'`).map((r) => r.id as string);
  await owner`DELETE FROM property WHERE slug LIKE 'p5imp-%' OR id LIKE 'demo-%'`;
  await owner`DELETE FROM audit_log WHERE at >= ${startedAt} AND (action = 'property.imported' OR entity_id = ANY(${ids}))`;
}

beforeAll(clean);
afterAll(async () => {
  await clean();
  await app.end();
  await owner.end();
  rmSync(root, { recursive: true, force: true });
});

describe('importStanovi', () => {
  it('validan stan → published; nepotpun → nacrt + razlog; bez fotografije → nacrt; bez strukture → odbijen', async () => {
    const ok = item(spec(1), [await jpeg('a1.jpg', 10), await jpeg('a2.jpg', 60)]);
    const noPhoto = item(spec(2), []);
    const missing = item(spec(3, { structure: undefined }), [await jpeg('m1.jpg', 90)]);
    const r = await importStanovi(db, [ok, noPhoto, missing], { apply: true, invalidate: noop });
    const by = Object.fromEntries(r.items.map((i) => [i.folder, i]));
    expect(by.P5IMP1).toMatchObject({ status: 'published', photosAdded: 2 });
    expect(by.P5IMP2!.status).toBe('draft');
    expect(by.P5IMP2!.reasons).toContain('Potrebna je najmanje jedna fotografija.');
    expect(by.P5IMP3!.status).toBe('rejected');
    expect(by.P5IMP3!.reasons.join(' ')).toMatch(/struktura/);
    const rows = await rowsOf();
    expect(rows.map((x) => [x.slug, x.publication])).toEqual([
      [slugFor(ok.spec), 'published'],
      [slugFor(noPhoto.spec), 'draft'],
    ]); // odbijeni stan nema reda; jedan loš stan ne obara ostale
    // objavljen oglas je isti kao iz admina: nije demo, slug zaključan, cijena u centima
    const [p] = await owner`SELECT is_demo, slug_locked, price_cents, transaction, city, availability FROM property WHERE slug = ${slugFor(ok.spec)}`;
    expect(p).toMatchObject({ is_demo: false, slug_locked: true, price_cents: '40100', transaction: 'rent', city: 'podgorica', availability: 'available' });
  }, 60_000);

  it('naslovna je prva; alt automatski kao u adminu; izvorni fajl nije ostao kao EXIF/GPS (WebP varijante)', async () => {
    const slug = slugFor(spec(1));
    const imgs = await owner`SELECT i.position, i.alt, i.storage_key FROM property_image i JOIN property p ON p.id = i.property_id WHERE p.slug = ${slug} ORDER BY i.position`;
    expect(imgs.map((i) => i.position)).toEqual([0, 1]);
    expect(imgs[0]!.alt).toBe('P5imp probni stan 1, fotografija 1');
    expect(imgs[0]!.storage_key).toContain(uploadIdFor(slug, 'a1.jpg')); // prva u redoslijedu = a1
    const files = readdirSync(path.join(uploads, path.dirname(imgs[0]!.storage_key as string)));
    expect(files.every((f) => f.endsWith('.webp'))).toBe(true);
  });

  it('ponovni uvoz: isti broj oglasa, fotografija i fajlova; nema duplikata', async () => {
    const a = await imagesOf();
    const rows = await rowsOf();
    const files = countFiles(uploads);
    let invalidated: string[] | undefined;
    const r = await importStanovi(
      db,
      [item(spec(1), [path.join(photos, 'a1.jpg'), path.join(photos, 'a2.jpg')]), item(spec(2), [])],
      { apply: true, invalidate: (s) => (invalidated = s) },
    );
    expect(r.items.map((i) => [i.existed, i.photosAdded])).toEqual([[true, 0], [true, 0]]);
    expect(r.items[0]!.photosExisting).toBe(2);
    expect(await imagesOf()).toEqual(a);
    expect(await rowsOf()).toEqual(rows);
    expect(countFiles(uploads)).toBe(files);
    expect(invalidated).toBeUndefined(); // ništa nije promijenjeno, pa ni invalidacije
  });

  it('nacrt bez fotografije se objavljuje kad fotografija stigne (nastavak prekinutog uvoza), bez dupliranja oglasa', async () => {
    const r = await importStanovi(db, [item(spec(2), [await jpeg('n1.jpg', 200)])], { apply: true, invalidate: noop });
    expect(r.items[0]).toMatchObject({ existed: true, status: 'published', photosAdded: 1 });
    expect((await rowsOf()).length).toBe(2);
  });

  it('HEIC i oštećena fotografija se odbijaju uz poruku; ostale prolaze; svi loši → nacrt', async () => {
    const heic = path.join(photos, 'x.heic');
    writeFileSync(heic, Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(32)]));
    const corrupt = path.join(photos, 'bad.jpg');
    writeFileSync(corrupt, Buffer.from('nije fotografija'));
    const mixed = item(spec(4), [heic, await jpeg('g1.jpg', 30), corrupt]);
    const allBad = item(spec(5), [heic, corrupt]);
    const r = await importStanovi(db, [mixed, allBad], { apply: true, invalidate: noop });
    expect(r.items[0]).toMatchObject({ status: 'published', photosAdded: 1 });
    expect(r.items[0]!.photoIssues.map((p) => p.code).sort()).toEqual(['corrupt', 'heic']);
    expect(r.items[0]!.photoIssues.find((p) => p.code === 'heic')!.message).toMatch(/HEIC format nije podržan/);
    expect(r.items[1]!.status).toBe('draft');
    expect(r.items[1]!.reasons).toContain('Potrebna je najmanje jedna fotografija.');
  });

  it('dry-run ne upisuje ništa (baza, fajlovi, keš, audit)', async () => {
    const before = { rows: await rowsOf(), imgs: await imagesOf(), files: countFiles(uploads) };
    const [{ n: auditBefore }] = (await owner`SELECT count(*)::int AS n FROM audit_log`) as [{ n: number }];
    let invalidated = false;
    const fresh = item(spec(6), [await jpeg('d1.jpg', 70)], true);
    const r = await importStanovi(db, [fresh], { apply: false, invalidate: () => (invalidated = true) });
    expect(r.items[0]).toMatchObject({ status: 'published', existed: false, photosAdded: 1, featured: true }); // "bilo bi"
    expect(await rowsOf()).toEqual(before.rows);
    expect(await imagesOf()).toEqual(before.imgs);
    expect(countFiles(uploads)).toBe(before.files);
    const [{ n: auditAfter }] = (await owner`SELECT count(*)::int AS n FROM audit_log`) as [{ n: number }];
    expect(auditAfter).toBe(auditBefore);
    expect(invalidated).toBe(false);
  });

  it('istaknutih nikad više od 6: zahtjev za 7 se odbija prije upisa; ograničenje važi i uz već istaknute', async () => {
    const seven = await Promise.all([1, 2, 3, 4, 5, 6, 7].map(async (n) => item(spec(20 + n), [await jpeg(`f${n}.jpg`, 20 * n)], true)));
    await expect(importStanovi(db, seven, { apply: true, invalidate: noop })).rejects.toThrow(/najviše 6/);
    expect((await rowsOf()).filter((r) => /stan-2[1-7]-/.test(String(r.slug)))).toHaveLength(0);

    await owner`UPDATE property SET featured = false WHERE featured = true`;
    const five = seven.slice(0, 5);
    const r1 = await importStanovi(db, five, { apply: true, invalidate: noop });
    expect(r1.items.every((i) => i.featured)).toBe(true);
    const two = seven.slice(5);
    const r2 = await importStanovi(db, two, { apply: true, invalidate: noop }); // 5 + 2 = 7 > 6
    expect(r2.items.filter((i) => i.featured)).toHaveLength(1);
    expect(r2.items.find((i) => !i.featured)!.reasons.join(' ')).toMatch(/Nije istaknut/);
    const [{ n }] = (await owner`SELECT count(*)::int AS n FROM property WHERE featured = true`) as [{ n: number }];
    expect(n).toBeLessThanOrEqual(6);
  }, 60_000);

  it('apply: audit zapis o uvozu sa brojačima, bez ličnih podataka; invalidacija sa svim izmijenjenim slugovima', async () => {
    let invalidated: string[] = [];
    const s = spec(8);
    const r = await importStanovi(db, [item(s, [await jpeg('au1.jpg', 120)])], { apply: true, invalidate: (x) => (invalidated = x) });
    expect(invalidated).toEqual([slugFor(s)]);
    expect(r.cacheInvalidated).toBe(true);
    const [row] = await owner`SELECT actor_id, entity, details FROM audit_log WHERE action = 'property.imported' AND at >= ${startedAt} ORDER BY id DESC LIMIT 1`;
    expect(row).toMatchObject({ actor_id: null, entity: 'property' });
    expect(Object.values(row!.details as Record<string, unknown>).every((v) => typeof v === 'number')).toBe(true);
    expect(JSON.stringify(row!.details)).not.toMatch(/@|stan|P5imp/i);
  });

  it('neuspjela invalidacija ne poništava uvoz: upozorenje + audit', async () => {
    const r = await importStanovi(db, [item(spec(9), [await jpeg('iv1.jpg', 140)])], {
      apply: true,
      invalidate: () => {
        throw new Error('izvan Next procesa');
      },
    });
    expect(r.items[0]!.status).toBe('published');
    expect(r.cacheInvalidated).toBe(false);
    expect(r.cacheWarning).toBe('izvan Next procesa');
    const [{ n }] = (await owner`SELECT count(*)::int AS n FROM audit_log WHERE action = 'property.cache_invalidation_failed' AND at >= ${startedAt}`) as [{ n: number }];
    expect(n).toBeGreaterThanOrEqual(1);
  });
});

describe('replacePhotos (--replace-photos)', () => {
  const keyFiles = (keys: string[]) => keys.flatMap((k) => readdirSync(path.join(uploads, path.dirname(k))).filter((f) => f.startsWith(path.basename(k))));

  it('zamjenjuje sve fotografije: nove prve u zadatom redoslijedu, stari fajlovi obrisani tek poslije, oglas ostaje objavljen, keš istaknut', async () => {
    const s = spec(30);
    const first = item(s, [await jpeg('r1.jpg', 10), await jpeg('r2.jpg', 50)]);
    await importStanovi(db, [first], { apply: true, invalidate: noop });
    const slug = slugFor(s);
    const oldKeys = (await owner`SELECT i.storage_key AS k FROM property_image i JOIN property p ON p.id = i.property_id WHERE p.slug = ${slug}`).map((r) => r.k as string);
    expect(oldKeys).toHaveLength(2);
    expect(keyFiles(oldKeys).length).toBeGreaterThan(0);

    const next = item(s, [await jpeg('r3.jpg', 150), await jpeg('r4.jpg', 200), await jpeg('r5.jpg', 250)]);
    let invalidated: string[] = [];
    const dry = await replacePhotos(db, next, { apply: false });
    expect(dry).toMatchObject({ ok: true, added: 3, removed: 2 });
    expect((await owner`SELECT count(*)::int AS n FROM property_image i JOIN property p ON p.id = i.property_id WHERE p.slug = ${slug}`)[0]!.n).toBe(2); // dry-run ne dira

    const r = await replacePhotos(db, next, { apply: true, invalidate: (x) => (invalidated = x) });
    expect(r).toMatchObject({ ok: true, added: 3, removed: 2, cacheInvalidated: true });
    expect(invalidated).toEqual([slug]);
    const now = await owner`SELECT i.storage_key AS k, i.position FROM property_image i JOIN property p ON p.id = i.property_id WHERE p.slug = ${slug} ORDER BY i.position`;
    expect(now.map((x) => x.position)).toEqual([0, 1, 2]);
    expect(now.some((x) => oldKeys.includes(x.k as string))).toBe(false);
    expect(keyFiles(oldKeys)).toHaveLength(0); // stari fajlovi obrisani
    expect(keyFiles(now.map((x) => x.k as string)).length).toBeGreaterThan(0);
    expect((await owner`SELECT publication FROM property WHERE slug = ${slug}`)[0]!.publication).toBe('published');
  });

  it('ako nijedna nova fotografija ne prođe obradu, stare ostaju; nepostojeći oglas se odbija', async () => {
    const s = spec(30);
    const slug = slugFor(s);
    const before = await owner`SELECT storage_key FROM property_image i JOIN property p ON p.id = i.property_id WHERE p.slug = ${slug} ORDER BY i.position`;
    const bad = path.join(photos, 'bad2.jpg');
    writeFileSync(bad, Buffer.from('nije fotografija'));
    const r = await replacePhotos(db, item(s, [bad]), { apply: true, invalidate: noop });
    expect(r.ok).toBe(false);
    expect(r.photoIssues[0]!.code).toBe('corrupt');
    expect(await owner`SELECT storage_key FROM property_image i JOIN property p ON p.id = i.property_id WHERE p.slug = ${slug} ORDER BY i.position`).toEqual(before);
    const none = await replacePhotos(db, item(spec(31), [await jpeg('z1.jpg', 5)]), { apply: true, invalidate: noop });
    expect(none.ok).toBe(false);
    expect(none.reasons.join(' ')).toMatch(/ne postoji/);
  });
});

describe('archiveDemo', () => {
  it('dry-run ne mijenja ništa; apply arhivira samo demo, skida istaknuto, invalidira keš', async () => {
    await seedDemo(db, { ids: ['demo-01', 'demo-02'] });
    await owner`UPDATE property SET featured = true WHERE id = 'demo-01'`;
    const real = slugFor(spec(1));
    const catalogBefore = (await listPublishedIndex(db, { includeDemo: true })).map((p) => p.slug);
    const demoSlug = (await owner`SELECT slug FROM property WHERE id = 'demo-01'`)[0]!.slug as string;
    expect(catalogBefore).toEqual(expect.arrayContaining([demoSlug, real]));

    const dry = await archiveDemo(db, { apply: false });
    expect(dry.archived.map((a) => a.id)).toEqual(expect.arrayContaining(['demo-01', 'demo-02']));
    expect((await owner`SELECT publication FROM property WHERE id = 'demo-01'`)[0]!.publication).toBe('published');

    let invalidated: string[] = [];
    const r = await archiveDemo(db, { apply: true, invalidate: (s) => (invalidated = s) });
    expect(invalidated.sort()).toEqual(r.archived.map((a) => a.slug).sort());
    expect(await owner`SELECT id FROM property WHERE is_demo = true AND publication <> 'archived'`).toHaveLength(0);
    expect((await owner`SELECT featured FROM property WHERE id = 'demo-01'`)[0]!.featured).toBe(false);
    expect((await owner`SELECT publication FROM property WHERE slug = ${real}`)[0]!.publication).toBe('published'); // stvarni oglas netaknut

    // katalog i detalj (iste funkcije kao javni repozitorij, sa i bez demo režima)
    const catalog = await listPublishedIndex(db, { includeDemo: true });
    expect(catalog.some((p) => p.isDemo)).toBe(false);
    expect(catalog.some((p) => p.slug === real)).toBe(true);
    for (const a of r.archived) expect(await getPublishedPropertyBySlug(db, { includeDemo: true }, a.slug)).toBeNull();

    const again = await archiveDemo(db, { apply: true, invalidate: noop }); // idempotentno
    expect(again.archived).toHaveLength(0);
  }, 60_000);
});

describe('guard ciljne baze', () => {
  const saved = { url: process.env.DATABASE_URL, up: process.env.UPLOADS_DIR };
  const restore = () => {
    process.env.DATABASE_URL = saved.url;
    process.env.UPLOADS_DIR = saved.up;
  };

  it('odbija _test i _e2e baze, prihvata običnu; kredencijali se ne vraćaju', () => {
    try {
      process.env.UPLOADS_DIR = uploads;
      process.env.DATABASE_URL = 'postgres://u:tajna@localhost:5433/aleksic_capital_test';
      expect(() => resolveTarget()).toThrow(/_test i _e2e/);
      process.env.DATABASE_URL = 'postgres://u:tajna@localhost:5433/aleksic_capital_e2e';
      expect(() => resolveTarget()).toThrow(/_test i _e2e/);
      process.env.DATABASE_URL = 'postgres://u:tajna@localhost:5433/aleksic_capital';
      const t = resolveTarget();
      expect(t).toEqual({ host: 'localhost', port: '5433', database: 'aleksic_capital' });
      expect(JSON.stringify(t)).not.toContain('tajna');
    } finally {
      restore();
    }
  });

  it('podrazumijevani režim je dry-run; --apply i --dry-run se isključuju', () => {
    expect(parseMode([])).toEqual({ apply: false });
    expect(parseMode(['--dry-run'])).toEqual({ apply: false });
    expect(parseMode(['--apply'])).toEqual({ apply: true });
    expect(() => parseMode(['--apply', '--dry-run'])).toThrow();
    expect(() => parseMode(['--force'])).toThrow(/Nepoznat/);
    expect(parseMode(['--apply', '--replace-photos', 'STAN5'])).toEqual({ apply: true, replacePhotos: 'STAN5' });
    expect(parseMode(['--replace-photos', 'x'])).toEqual({ apply: false, replacePhotos: 'x' });
    expect(() => parseMode(['--replace-photos'])).toThrow(/slug\|folder/);
  });
});
