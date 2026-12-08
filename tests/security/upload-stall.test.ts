// Regresija za nalaz 4: zaglavljene upload konekcije jednog admina ne blokiraju normalan upload drugog admina;
// zaglavljena konekcija dobija 408 poslije idle timeouta, a svi resursi se oslobađaju i pri prekidu veze.
import net from 'node:net';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACTIONS_FILE, callAction, form, validFields } from '../helpers/server-action';
import { DIST, startServer, TEST_SECRET, type TestServer } from '../helpers/next-server';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../helpers/auth-env';
import { testUrls } from '../db/guard';

const env = connect();
process.env.DATABASE_URL = testUrls().app;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
const PORT = 3433;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.BETTER_AUTH_URL = BASE;
const h = makeAuth(env, {}, BASE);
let server: TestServer;
let uploads: string;
let cookieA = '';
let cookieB = '';
let propertyId = '';
let jpeg: Buffer;

async function login(name: string) {
  const r = await fetch(`${BASE}/api/auth/sign-in/email`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ email: emailOf(name), password: STRONG }) });
  expect(r.status).toBe(200);
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}

const upload = (cookie: string, body: Buffer = jpeg) =>
  fetch(`${BASE}/api/admin/photos?propertyId=${propertyId}&uploadId=${crypto.randomUUID()}`, { method: 'POST', headers: { cookie, origin: BASE, 'x-forwarded-for': freshIp() }, body: new Uint8Array(body) });

/** Sirova konekcija: header sa Content-Length 1 MB, pa samo 50 bajta tijela, i staje. */
function stalled(cookie: string): Promise<{ socket: net.Socket; status: () => Promise<number> }> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(PORT, '127.0.0.1');
    let data = '';
    let waiter: ((n: number) => void) | undefined;
    socket.on('data', (d) => {
      data += d.toString('latin1');
      const m = /^HTTP\/1\.1 (\d{3})/.exec(data);
      if (m) waiter?.(Number(m[1]));
    });
    socket.on('error', () => waiter?.(-1));
    socket.on('close', () => waiter?.(-1));
    socket.on('connect', () => {
      socket.write(`POST /api/admin/photos?propertyId=${propertyId}&uploadId=${crypto.randomUUID()} HTTP/1.1\r\nHost: 127.0.0.1:${PORT}\r\nOrigin: ${BASE}\r\nCookie: ${cookie}\r\nx-forwarded-for: ${freshIp()}\r\nContent-Type: application/octet-stream\r\nContent-Length: 1000000\r\n\r\n`);
      socket.write(Buffer.alloc(50, 1));
      resolve({ socket, status: () => new Promise<number>((r) => { const m = /^HTTP\/1\.1 (\d{3})/.exec(data); if (m) r(Number(m[1])); else waiter = r; }) });
    });
    socket.on('error', reject);
  });
}

beforeAll(async () => {
  await env.owner`DELETE FROM property WHERE slug LIKE 'rgstall%'`;
  await cleanTestData(env);
  await makeUser(h.auth, 'rg-up-a', 'admin');
  await makeUser(h.auth, 'rg-up-b', 'admin');
  uploads = mkdtempSync(path.join(tmpdir(), 'ac-stall-'));
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1', UPLOADS_DIR: uploads });
  cookieA = await login('rg-up-a');
  cookieB = await login('rg-up-b');
  const created = await callAction<{ ok: boolean }>(ACTIONS_FILE, 'createPropertyAction', [null, form(validFields({ title: 'rgstall', reference: 'rgstall-ref', slug: 'rgstall-test' }))], { base: BASE, dist: DIST, cookie: cookieA });
  propertyId = /\/admin\/nekretnine\/([^/?;]+)/.exec(created.redirect ?? '')?.[1] ?? '';
  expect(propertyId).toMatch(/^[0-9a-f-]{36}$/);
  jpeg = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#789' } }).jpeg().toBuffer();
}, 300_000);

afterAll(async () => {
  await server?.stop();
  await env.owner`DELETE FROM audit_log WHERE entity = 'property' AND entity_id IN (SELECT id FROM property WHERE slug LIKE 'rgstall%')`;
  await env.owner`DELETE FROM property WHERE slug LIKE 'rgstall%'`;
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
  rmSync(uploads, { recursive: true, force: true });
});

describe('zaglavljene upload konekcije', () => {
  it('5 zaglavljenih konekcija admina A ne blokiraju normalan upload admina B (ni samog A poslije prekida)', async () => {
    const conns = await Promise.all(Array.from({ length: 5 }, () => stalled(cookieA)));
    await new Promise((r) => setTimeout(r, 500));
    // A je iznad svog limita (2): dodatne konekcije su odbijene odmah sa 503, ne drže ništa.
    const refused = (await Promise.all(conns.map((c) => Promise.race([c.status(), new Promise<number>((r) => setTimeout(() => r(0), 300))])))).filter((s) => s === 503);
    expect(refused.length).toBe(3);
    const t0 = Date.now();
    const b = await upload(cookieB);
    expect(b.status).toBe(201);
    expect(Date.now() - t0).toBeLessThan(5_000);
    for (const c of conns) c.socket.destroy();
    await new Promise((r) => setTimeout(r, 500));
    // Prekid veze oslobađa mjesto: A opet može uploadati.
    expect((await upload(cookieA)).status).toBe(201);
  }, 60_000);

  it('zaglavljena konekcija dobija 408 poslije idle timeouta (~15 s) i ne ostavlja .tmp fajlove', async () => {
    const t0 = Date.now();
    const c = await stalled(cookieA);
    expect(await c.status()).toBe(408);
    const ms = Date.now() - t0;
    expect(ms).toBeGreaterThan(14_000);
    expect(ms).toBeLessThan(25_000);
    c.socket.destroy();
    const files = readdirSync(uploads, { recursive: true }).map(String);
    expect(files.filter((f) => f.endsWith('.tmp'))).toEqual([]);
    expect((await upload(cookieB)).status).toBe(201);
  }, 60_000);
});
