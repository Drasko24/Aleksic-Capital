// Faza 3/4: javni sajt kroz stvaran `next start` nad *_test bazom, iz VLASTITOG distDir-a (.next-test), koji test sam gradi.
// Test nikad ne dijeli keš (Data Cache, route cache) sa dev serverom.
// Pokriva /media kroz Next server, izolaciju draft/archived, keš sa invalidacijom i veličinu indeksa.
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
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
const TOKEN = 'phase3-test-token';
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
async function invalidate(slugs: string[] = []) {
  const r = await fetch(`${BASE}/api/test-helpers/invalidate`, {
    method: 'POST',
    headers: { 'x-test-token': TOKEN, 'content-type': 'application/json' },
    body: JSON.stringify({ slugs }),
  });
  expect(r.status).toBe(200);
}
const DIST = '.next-test';
const clean = () => owner`DELETE FROM property WHERE id LIKE 'demo-%' OR id LIKE 'p3http-%'`;

beforeAll(async () => {
  rmSync(DIST, { recursive: true, force: true });
  execFileSync(process.execPath, ['node_modules/next/dist/bin/next', 'build'], {
    env: { ...process.env, NEXT_DIST_DIR: DIST, DATABASE_URL: '', NODE_ENV: 'production' },
    stdio: 'ignore',
  });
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
      AC_TEST_HELPERS: '1',
      AC_TEST_TOKEN: TOKEN,
      NEXT_DIST_DIR: DIST,
      NODE_ENV: 'production',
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
  rmSync(DIST, { recursive: true, force: true });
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
    expect((await get(`${cover.split('?')[0]}-${mw === 480 ? 960 : 2560}.webp`)).status).toBe(404); // iznad mw ne postoji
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

describe('keš: prvi javni zahtjev poslije mutacije vraća novu verziju', () => {
  const title = (v: string) => `Probni oglas ${ids.pub} ${v}`;
  const detail = `/nekretnine/${slug(ids.pub)}`;
  const apiIds = async () => ((await (await get(`/api/nekretnine?ids=${ids.pub}`)).json()) as { items: { title: string }[] }).items.map((i) => i.title);

  it('objava novog oglasa: lista, detalj, API i sitemap prije invalidacije stari, poslije novi', async () => {
    // zagrij keš (oglas još ne postoji)
    expect((await get(detail)).status).toBe(404);
    expect(await text('/sitemap.xml')).not.toContain(slug(ids.pub));
    expect(await text('/prodaja')).not.toContain(title('v1'));

    await insert(ids.pub, 'published', { title: title('v1') });

    // bez invalidacije keš je aktivan (dokaz da test mjeri keš, a ne ponovno čitanje baze)
    expect(await text('/sitemap.xml')).not.toContain(slug(ids.pub));
    expect(await apiIds()).toEqual([]);

    await invalidate([slug(ids.pub)]);

    expect(await text('/sitemap.xml')).toContain(slug(ids.pub));
    expect(await apiIds()).toEqual([title('v1')]);
    expect(await text('/prodaja')).toContain(title('v1'));
    expect(await text('/')).toContain(title('v1'));
    const d = await get(detail);
    expect(d.status).toBe(200);
    expect(await d.text()).toContain(title('v1'));
  });

  it('izmjena naslova: detalj i lista stari do invalidacije, zatim novi', async () => {
    await owner`UPDATE property SET title = ${title('v2')} WHERE id = ${ids.pub}`;
    expect(await text(detail)).toContain(title('v1'));
    expect(await text('/prodaja')).toContain(title('v1'));
    await invalidate([slug(ids.pub)]);
    const html = await text(detail);
    expect(html).toContain(title('v2'));
    expect(html).not.toContain(title('v1'));
    const list = await text('/prodaja');
    expect(list).toContain(title('v2'));
    expect(list).not.toContain(title('v1'));
    expect(await apiIds()).toEqual([title('v2')]);
  });

  it('arhiviranje: oglas nestaje iz liste, detalja, API-ja i sitemapa poslije invalidacije', async () => {
    await owner`UPDATE property SET publication = 'archived', featured = false WHERE id = ${ids.pub}`;
    await invalidate([slug(ids.pub)]);
    expect((await get(detail)).status).toBe(404);
    expect(await text('/sitemap.xml')).not.toContain(slug(ids.pub));
    expect(await apiIds()).toEqual([]);
    expect(await text('/prodaja')).not.toContain(slug(ids.pub));
  });

  it('oporavak: published → archived (404) → published → prvi zahtjev 200', async () => {
    await owner`UPDATE property SET publication = 'published', published_at = now() WHERE id = ${ids.pub}`;
    await invalidate([slug(ids.pub)]);
    expect((await get(detail)).status).toBe(200);
    await owner`UPDATE property SET publication = 'archived' WHERE id = ${ids.pub}`;
    await invalidate([slug(ids.pub)]);
    expect((await get(detail)).status).toBe(404);
    await owner`UPDATE property SET publication = 'published' WHERE id = ${ids.pub}`;
    await invalidate([slug(ids.pub)]);
    const back = await get(detail);
    expect(back.status).toBe(200);
    expect(await back.text()).toContain(title('v2'));
    expect(await text('/sitemap.xml')).toContain(slug(ids.pub));
  });

  it('helper je zatvoren bez tokena', async () => {
    const r = await fetch(`${BASE}/api/test-helpers/invalidate`, { method: 'POST' });
    expect(r.status).toBe(404);
  });
});

describe('test helper u produkcijskom buildu bez test varijabli', () => {
  it('bez AC_TEST_HELPERS i AC_TEST_TOKEN vraća 404 čak i uz „pogođen“ token', async () => {
    const port = PORT + 1;
    const env = { ...process.env, DATABASE_URL: appUrl, UPLOADS_DIR: uploads, NEXT_DIST_DIR: DIST, NODE_ENV: 'production' } as NodeJS.ProcessEnv;
    delete env.AC_TEST_HELPERS;
    delete env.AC_TEST_TOKEN;
    const bare: ChildProcess = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port), '-H', '127.0.0.1'], { env });
    try {
      for (let i = 0; i < 60; i++) {
        try {
          if ((await fetch(`http://127.0.0.1:${port}/robots.txt`)).ok) break;
        } catch {}
        await new Promise((r) => setTimeout(r, 500));
      }
      for (const headers of [{} as Record<string, string>, { 'x-test-token': TOKEN }, { 'x-test-token': '' }]) {
        const r = await fetch(`http://127.0.0.1:${port}/api/test-helpers/invalidate`, { method: 'POST', headers });
        expect(r.status).toBe(404);
      }
    } finally {
      bare.kill('SIGTERM');
    }
  });
});
