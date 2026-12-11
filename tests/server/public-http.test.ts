// Faza 3/4: javni sajt kroz stvaran `next start` nad *_test bazom, iz VLASTITOG distDir-a (.next-test), koji test sam gradi.
// Test nikad ne dijeli keš (Data Cache, route cache) sa dev serverom.
// Pokriva /media kroz Next server i izolaciju draft/archived. Keš i invalidacija kroz prave Server Actions: tests/admin/admin-http.test.ts.
import { type ChildProcess, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/db/schema';
import { seedDemo } from '@/data/seed-demo';
import { testUrls } from '../db/guard';

const PORT = 3311;
const BASE = `http://127.0.0.1:${PORT}`;
const { app: appUrl, owner: ownerUrl } = testUrls();
const owner = postgres(ownerUrl, { max: 1, connect_timeout: 5, onnotice: () => {} });
const appClient = postgres(appUrl, { max: 1, connect_timeout: 5, onnotice: () => {} });
const uploads = mkdtempSync(path.join(tmpdir(), 'ac-http-uploads-'));
process.env.UPLOADS_DIR = uploads;
let server: ChildProcess;
let log = '';

const ids = { draft: 'p3http-draft', archived: 'p3http-archived', sold: 'p3http-sold', rented: 'p3http-rented', pub: 'p3http-pub' };
const slug = (id: string) => `${id}-slug`;
const insert = (id: string, publication: 'draft' | 'published' | 'archived', over: { availability?: string; transaction?: string; title?: string } = {}) =>
  owner`INSERT INTO property (id, slug, publication, availability, published_at, is_demo, transaction, kind, structure, title, summary, city, area)
        VALUES (${id}, ${slug(id)}, ${publication}, ${over.availability ?? 'available'}, ${publication === 'draft' ? null : new Date('2027-01-01T00:00:00Z')},
                false, ${over.transaction ?? 'sale'}, 'apartment', 'studio', ${over.title ?? 'Probni oglas ' + id}, 's', 'tivat', 30)`;

const get = (p: string) => fetch(BASE + p, { redirect: 'manual' });
const text = async (p: string) => (await get(p)).text();
const DIST = '.next-test';
const clean = () => owner`DELETE FROM property WHERE id LIKE 'demo-%' OR id LIKE 'p3http-%'`;

beforeAll(async () => {
  rmSync(`${DIST}/cache`, { recursive: true, force: true });
  await clean();
  await seedDemo(drizzle(appClient, { schema }), { ids: ['demo-01'] });
  await insert(ids.draft, 'draft');
  await insert(ids.archived, 'archived');
  await insert(ids.sold, 'published', { availability: 'sold' });
  await insert(ids.rented, 'published', { availability: 'rented', transaction: 'rent' });
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT), '-H', '127.0.0.1'], {
    env: {
      ...process.env,
      DATABASE_URL: appUrl,
      UPLOADS_DIR: uploads,
      NEXT_DIST_DIR: DIST,
      NODE_ENV: 'production',
      AC_ALLOW_LOCAL_SMTP: '1', // lokalni test produkcijskog builda koristi Mailpit (start-guard, mail.ts)
      AC_ALLOW_NO_TRUSTED_PROXIES: '1',
    },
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
  if (process.env.SHOW_SERVER_LOG) console.log(log);
  server?.kill('SIGTERM');
  await clean();
  await new Promise((r) => setTimeout(r, 300));
  rmSync(`${DIST}/cache`, { recursive: true, force: true });
  await owner.end();
  await appClient.end();
  rmSync(uploads, { recursive: true, force: true });
});

describe('/media kroz Next server', () => {
  let src = '';
  beforeAll(async () => {
    const [row] = (await owner`SELECT storage_key, width FROM property_image WHERE property_id = 'demo-01' ORDER BY position LIMIT 1`) as [{ storage_key: string; width: number }];
    src = `/media/${row.storage_key}`;
  });

  it('seedovana fotografija: 200, image/webp, immutable', async () => {
    const r = await get(`${src}-480.webp`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/webp');
    expect(r.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect((await r.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  });

  it('src iz API-ja (?mw=) vodi na postojeću varijantu preko loadera', async () => {
    const { items } = (await (await get('/api/nekretnine?ids=demo-01')).json()) as { items: { cover: { src: string } }[] };
    const cover = items[0]!.cover.src;
    expect(cover).toMatch(/\?mw=\d+$/);
    const mw = Number(cover.split('mw=')[1]);
    expect((await get(`${cover.split('?')[0]}-${mw}.webp`)).status).toBe(200);
    // Iznad mw varijanta ne postoji: server vraća najbližu postojeću, ali bez trajnog keša.
    const above = await get(`${cover.split('?')[0]}-${mw === 480 ? 960 : 2560}.webp`);
    expect(above.status).toBe(200);
    expect(above.headers.get('cache-control')).not.toContain('immutable');
  });

  it('nepostojeći ključ i nepostojeća širina: 404', async () => {
    expect((await get('/media/properties/demo-01/00000000-0000-4000-8000-000000000000-480.webp')).status).toBe(404);
    expect((await get(`${src}-777.webp`)).status).toBe(404);
    expect((await get(`${src}.webp`)).status).toBe(404);
  });

  it('path traversal: 400/404, nikad sadržaj', async () => {
    for (const p of [
      '/media/../../.env',
      '/media/properties/demo-01/..%2F..%2F..%2F.env',
      '/media/%2e%2e/%2e%2e/package.json',
      '/media/properties/..%2f..%2f..%2fpackage.json-480.webp',
      '/media/properties/demo-01/%2e%2e/x-480.webp',
      '/media/%2Fetc%2Fpasswd',
    ]) {
      const r = await fetch(BASE + p, { redirect: 'manual' });
      expect([400, 404], p).toContain(r.status);
      const body = await r.text();
      expect(body, p).not.toMatch(/DATABASE_URL|aleksic-capital|root:/); // nikad sadržaj fajla; tijelo je poruka ili 404 stranica
    }
  });
});

describe('izolacija: draft i archived', () => {
  it('detalj: draft i archived su 404, sold i rented rade', async () => {
    expect((await get(`/nekretnine/${slug(ids.draft)}`)).status).toBe(404);
    expect((await get(`/nekretnine/${slug(ids.archived)}`)).status).toBe(404);
    expect((await get(`/nekretnine/${slug(ids.sold)}`)).status).toBe(200);
    expect((await get(`/nekretnine/${slug(ids.rented)}`)).status).toBe(200);
  });

  it('katalog, početna, sitemap i API ne sadrže draft/archived; sold/rented su samo u sitemapu i API-ju po ID-ju', async () => {
    const sitemap = await text('/sitemap.xml');
    for (const id of [ids.draft, ids.archived]) expect(sitemap).not.toContain(slug(id));
    for (const id of [ids.sold, ids.rented]) expect(sitemap).toContain(slug(id));

    const api = (await (await get(`/api/nekretnine?ids=${Object.values(ids).join(',')}`)).json()) as { items: { id: string }[] };
    const apiIds = api.items.map((i) => i.id);
    expect(apiIds).not.toContain(ids.draft);
    expect(apiIds).not.toContain(ids.archived);

    for (const page of ['/prodaja', '/izdavanje', '/nekretnine', '/']) {
      const html = await text(page);
      for (const id of [ids.draft, ids.archived]) expect(html, `${page} ${id}`).not.toContain(slug(id));
      for (const id of [ids.draft, ids.archived]) expect(html, `${page} ${id}`).not.toContain('Probni oglas ' + id);
      // sold/rented ostaju van lista (isListed), kao u fixture ponašanju
      for (const id of [ids.sold, ids.rented]) expect(html, `${page} ${id}`).not.toContain(slug(id));
    }
  });
});
