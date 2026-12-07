// Faza 2: seed je idempotentan, ne gazi admin izmjene i ne ostavlja fajlove pri neuspjehu.
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/db/schema';
import { seedDemo } from '@/data/seed-demo';
import { testUrls } from './guard';

const { app: appUrl, owner: ownerUrl } = testUrls();
const opts = { max: 1, connect_timeout: 5, onnotice: () => {} };
const appClient = postgres(appUrl, opts);
const owner = postgres(ownerUrl, opts);
const db = drizzle(appClient, { schema });
const uploads = mkdtempSync(path.join(tmpdir(), 'ac-seed-uploads-'));
const extra = mkdtempSync(path.join(tmpdir(), 'ac-seed-public-'));
process.env.UPLOADS_DIR = uploads;

const countFiles = (dir: string): number =>
  readdirSync(dir, { withFileTypes: true }).reduce(
    (n, e) => n + (e.isDirectory() ? countFiles(path.join(dir, e.name)) : 1),
    0,
  );

async function snapshot() {
  const props = await owner`SELECT * FROM property WHERE id LIKE 'demo-%' ORDER BY id`;
  const imgs = await owner`SELECT * FROM property_image WHERE property_id LIKE 'demo-%' ORDER BY property_id, position`;
  return JSON.stringify({ props, imgs });
}

async function clean() {
  await owner`DELETE FROM property WHERE id LIKE 'demo-%' OR id LIKE 'p2test-%'`;
}

beforeAll(clean);
afterAll(async () => {
  await clean();
  await appClient.end();
  await owner.end();
  rmSync(uploads, { recursive: true, force: true });
  rmSync(extra, { recursive: true, force: true });
});

describe('seedDemo', () => {
  it('prvi seed upisuje oglase, fotografije i varijante na disk', async () => {
    const r = await seedDemo(db, { ids: ['demo-01', 'demo-02'] });
    expect(r).toEqual({ inserted: ['demo-01', 'demo-02'], skipped: [] });
    const [{ n }] = (await owner`SELECT count(*)::int AS n FROM property_image WHERE property_id IN ('demo-01','demo-02')`) as [{ n: number }];
    expect(n).toBeGreaterThan(6);
    expect(countFiles(uploads)).toBeGreaterThanOrEqual(n * 3); // najmanje 3 varijante po fotografiji
    const [row] = await owner`SELECT publication, availability, is_demo, slug_locked, published_at, price_cents FROM property WHERE id='demo-01'`;
    expect(row).toMatchObject({ publication: 'published', availability: 'available', is_demo: true, slug_locked: true, price_cents: '17200000' });
    expect((row!.published_at as Date).toISOString()).toBe('2026-11-26T00:00:00.000Z');
  }, 60_000);

  it('drugi seed: iste vrijednosti u bazi, isti broj fajlova', async () => {
    const before = await snapshot();
    const files = countFiles(uploads);
    const r = await seedDemo(db, { ids: ['demo-01', 'demo-02'] });
    expect(r).toEqual({ inserted: [], skipped: ['demo-01', 'demo-02'] });
    expect(await snapshot()).toBe(before);
    expect(countFiles(uploads)).toBe(files);
  }, 60_000);

  it('ne gazi admin izmjene (tekst, status, uklonjena fotografija)', async () => {
    await owner`UPDATE property SET title='Izmijenjeno u adminu', publication='archived', featured=false WHERE id='demo-01'`;
    await owner`DELETE FROM property_image WHERE property_id='demo-02' AND position=0`;
    const before = await snapshot();
    await seedDemo(db, { ids: ['demo-01', 'demo-02'] });
    expect(await snapshot()).toBe(before);
    const [row] = await owner`SELECT title, publication FROM property WHERE id='demo-01'`;
    expect(row).toMatchObject({ title: 'Izmijenjeno u adminu', publication: 'archived' });
  }, 60_000);

  it('slug zauzet drugim ID-jem: oglas se preskače, fajlovi se ne pišu', async () => {
    // demo-02 je već u bazi; uklanjamo ga i zauzimamo njegov slug drugim ID-jem
    const [{ slug }] = (await owner`SELECT slug FROM property WHERE id='demo-02'`) as [{ slug: string }];
    await owner`DELETE FROM property WHERE id='demo-02'`;
    await owner`INSERT INTO property (id, slug, transaction, kind, structure, title, summary, city, area)
                VALUES ('p2test-slug', ${slug}, 'sale', 'apartment', 'studio', 't', 's', 'Tivat', 30)`;
    const files = countFiles(uploads);
    const r = await seedDemo(db, { ids: ['demo-02'] });
    expect(r).toEqual({ inserted: [], skipped: ['demo-02'] });
    expect(countFiles(uploads)).toBe(files);
  }, 60_000);

  it('greška usred oglasa: nema reda u bazi i nema novih fajlova', async () => {
    // privremeni public/ sa samo prvom fotografijom demo-03; druga fali pa čitanje pada
    mkdirSync(path.join(extra, 'images/properties/demo-03'), { recursive: true });
    cpSync('public/images/properties/demo-03/01.webp', path.join(extra, 'images/properties/demo-03/01.webp'));
    const files = countFiles(uploads);
    await expect(seedDemo(db, { ids: ['demo-03'], publicDir: extra })).rejects.toThrow();
    expect(countFiles(uploads)).toBe(files);
    expect(await owner`SELECT 1 FROM property WHERE id='demo-03'`).toHaveLength(0);
  }, 60_000);
});
