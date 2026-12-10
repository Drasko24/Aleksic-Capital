// archive-demo kroz stvaran `next start` nad *_test bazom (vlastiti distDir .next-test, hladan keš): poslije arhiviranja
// demo oglasi nestaju iz kataloga (/izdavanje, /nekretnine), detalja (404), sitemap-a i /api/nekretnine; stvarni oglas ostaje.
import { type ChildProcess, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/db/schema';
import { archiveDemo } from '@/data/archive-demo';
import { importStanovi, slugFor } from '@/data/import-stanovi';
import { listPublishedIndex } from '@/data/public-queries';
import { seedDemo } from '@/data/seed-demo';
import { testUrls } from '../db/guard';

const PORT = 3315;
const BASE = `http://127.0.0.1:${PORT}`;
const DIST = '.next-test';
const { app: appUrl, owner: ownerUrl } = testUrls();
const owner = postgres(ownerUrl, { max: 1, connect_timeout: 5, onnotice: () => {} });
const appClient = postgres(appUrl, { max: 2, connect_timeout: 5, onnotice: () => {} });
const db = drizzle(appClient, { schema });
const root = mkdtempSync(path.join(tmpdir(), 'ac-archive-http-'));
const uploads = path.join(root, 'uploads');
mkdirSync(uploads);
process.env.UPLOADS_DIR = uploads;
let server: ChildProcess;
let log = '';
let demoSlugs: string[] = [];
let realSlug = '';
const startedAt = new Date();

const get = (p: string) => fetch(BASE + p, { redirect: 'manual' });
const clean = async () => {
  const ids = (await owner`SELECT id FROM property WHERE slug LIKE 'p5http-%'`).map((r) => r.id as string);
  await owner`DELETE FROM property WHERE slug LIKE 'p5http-%' OR id LIKE 'demo-%'`;
  await owner`DELETE FROM audit_log WHERE at >= ${startedAt} AND (action = 'property.imported' OR entity_id = ANY(${ids}))`;
};

beforeAll(async () => {
  rmSync(`${DIST}/cache`, { recursive: true, force: true });
  await clean();
  await seedDemo(db, { ids: ['demo-01', 'demo-02'] });
  const photo = path.join(root, 'p.jpg');
  await sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: 90, g: 120, b: 160 } } }).jpeg().toFile(photo);
  const spec = { folder: 'P5HTTP1', title: 'P5http stvarni stan', summary: 'Probni stan.', description: ['Opis.'], kind: 'apartment' as const, structure: 'one-bedroom' as const, district: 'Pobrežje', priceEur: 450, area: 45, amenities: [] };
  await importStanovi(db, [{ spec, city: 'podgorica', photoFiles: [photo], featured: false }], { apply: true, invalidate: () => {} });
  realSlug = slugFor(spec);
  demoSlugs = (await owner`SELECT slug FROM property WHERE id IN ('demo-01','demo-02')`).map((r) => r.slug as string);

  // kontrola: prije arhiviranja demo oglasi su u katalogu (inače bi test ispod bio bez značenja)
  expect((await listPublishedIndex(db, { includeDemo: true })).map((p) => p.slug)).toEqual(expect.arrayContaining(demoSlugs));
  await archiveDemo(db, { apply: true, invalidate: () => {} });

  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT), '-H', '127.0.0.1'], {
    env: { ...process.env, DATABASE_URL: appUrl, UPLOADS_DIR: uploads, NEXT_DIST_DIR: DIST, NODE_ENV: 'production', AC_ALLOW_LOCAL_SMTP: '1', AC_ALLOW_NO_TRUSTED_PROXIES: '1' },
  });
  server.stdout?.on('data', (d) => (log += d));
  server.stderr?.on('data', (d) => (log += d));
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(BASE + '/robots.txt')).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('next start nije podignut:\n' + log);
}, 300_000);

afterAll(async () => {
  server?.kill('SIGTERM');
  await clean();
  await new Promise((r) => setTimeout(r, 300));
  rmSync(`${DIST}/cache`, { recursive: true, force: true });
  await owner.end();
  await appClient.end();
  rmSync(root, { recursive: true, force: true });
});

describe('poslije archive-demo', () => {
  it('detalj demo oglasa je 404, stvarnog 200', async () => {
    for (const s of demoSlugs) expect((await get(`/nekretnine/${s}`)).status, s).toBe(404);
    expect((await get(`/nekretnine/${realSlug}`)).status).toBe(200);
  });

  it('sitemap ne sadrži demo oglase, sadrži stvarni', async () => {
    const xml = await (await get('/sitemap.xml')).text();
    for (const s of demoSlugs) expect(xml).not.toContain(s);
    expect(xml).toContain(realSlug);
  });

  it('/api/nekretnine ne vraća demo oglase', async () => {
    const { items } = (await (await get('/api/nekretnine?ids=demo-01,demo-02')).json()) as { items: unknown[] };
    expect(items).toHaveLength(0);
  });

  it('katalog (/izdavanje, /nekretnine) ne prikazuje demo oglase, prikazuje stvarni', async () => {
    for (const p of ['/izdavanje', '/nekretnine']) {
      const html = await (await get(p)).text();
      for (const s of demoSlugs) expect(html, `${p} ${s}`).not.toContain(s);
      expect(html, p).toContain(realSlug);
    }
  });
});
