// Trajni regresioni test za nalaz 1: naslov sa `</script><script>` ne izvršava skriptu u Chromiumu i WebKitu.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, webkit, type BrowserType } from '@playwright/test';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACTIONS_FILE, callAction, form, validFields } from '../helpers/server-action';
import { DIST, startServer, TEST_SECRET, type TestServer } from '../helpers/next-server';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../helpers/auth-env';
import { testUrls } from '../db/guard';

const env = connect();
process.env.DATABASE_URL = testUrls().app;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
const PORT = 3431;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.BETTER_AUTH_URL = BASE;
const h = makeAuth(env, {}, BASE);
const SCRIPT = '</script><script>window.__xss=1</script>';
let server: TestServer;
let uploads: string;
let cookie = '';
let slug = '';

type Res = { value?: { ok?: boolean }; redirect?: string };
const act = (name: string, args: unknown[]) => callAction<{ ok: boolean }>(ACTIONS_FILE, name, args, { base: BASE, dist: DIST, cookie }) as Promise<Res>;

beforeAll(async () => {
  await env.owner`DELETE FROM property WHERE slug LIKE 'rgxss%'`;
  await cleanTestData(env);
  await makeUser(h.auth, 'rg-xss-admin', 'admin');
  uploads = mkdtempSync(path.join(tmpdir(), 'ac-rgxss-'));
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1', UPLOADS_DIR: uploads });
  const r = await fetch(`${BASE}/api/auth/sign-in/email`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ email: emailOf('rg-xss-admin'), password: STRONG }) });
  expect(r.status).toBe(200);
  cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const created = await act('createPropertyAction', [null, form(validFields({ title: `rgxss ${SCRIPT}`, summary: `Sažetak ${SCRIPT}`, reference: 'rgxss-ref', slug: 'rgxss-test' }))]);
  const id = /\/admin\/nekretnine\/([^/?;]+)/.exec(created.redirect ?? '')?.[1] ?? '';
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  slug = (await env.owner`SELECT slug FROM property WHERE id = ${id}`)[0]!.slug as string;
  const jpeg = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#789' } }).jpeg().toBuffer();
  const up = await fetch(`${BASE}/api/admin/photos?propertyId=${id}&uploadId=${crypto.randomUUID()}`, { method: 'POST', headers: { cookie, origin: BASE, 'x-forwarded-for': freshIp() }, body: new Uint8Array(jpeg) });
  expect(up.status).toBe(201);
  expect((await act('publishPropertyAction', [id])).value).toMatchObject({ ok: true });
}, 300_000);

afterAll(async () => {
  await server?.stop();
  await env.owner`DELETE FROM audit_log WHERE entity = 'property' AND entity_id IN (SELECT id FROM property WHERE slug LIKE 'rgxss%')`;
  await env.owner`DELETE FROM property WHERE slug LIKE 'rgxss%'`;
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
  rmSync(uploads, { recursive: true, force: true });
});

describe('JSON-LD ne dozvoljava izlazak iz script bloka', () => {
  it('HTML ne sadrži sirov `</script><script>` niti nesigurne znakove unutar ld+json bloka', async () => {
    const html = await (await fetch(`${BASE}/nekretnine/${slug}`)).text();
    expect(html).not.toContain(SCRIPT);
    const block = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
    expect(block).toContain('\\u003c/script\\u003e');
    expect(block).not.toMatch(/[<>&]/);
    expect(JSON.parse(block).name).toContain(SCRIPT);
  });

  for (const [name, type] of [['Chromium', chromium], ['WebKit', webkit]] as [string, BrowserType][]) {
    it(`${name}: skripta iz naslova se ne izvršava, naslov je tekst`, async () => {
      const browser = await type.launch();
      try {
        const page = await browser.newPage();
        await page.goto(`${BASE}/nekretnine/${slug}`, { waitUntil: 'networkidle' });
        expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
        expect(await page.locator('h1').first().innerText()).toContain('</script>');
      } finally {
        await browser.close();
      }
    }, 60_000);
  }
});
