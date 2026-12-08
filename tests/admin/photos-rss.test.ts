// Faza 7, stavka 1: ponovljeno RSS mjerenje. Svjež `next start`; bazna linija se uzima POSLIJE zagrijavanja (nekoliko
// javnih stranica + jedan upload), pa se mjeri vrh pri 5 paralelnih uploada pravih 12 MP JPEG-ova (docs/assets/raw).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { callAction, ACTIONS_FILE, form, validFields, type ActionResponse } from '../helpers/server-action';
import { DIST, startServer, type TestServer } from '../helpers/next-server';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../helpers/auth-env';

const env = connect();
const PORT = 3362;
const BASE = `http://127.0.0.1:${PORT}`;
const PREFIX = 'p7rss';
const OUT = 'docs/plans/raw/phase-7-memory.txt';
const RAW = ['horizontal1.jpg', 'horizontal2.jpg', 'horizontal3.jpeg', 'horizontal4.jpeg'].map((f) => path.join('docs/assets/raw', f));
const h = makeAuth(env, {}, BASE);

let server: TestServer;
let cookie = '';
let uploads: string;

function rssMb(): number {
  const rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,rss=']).toString().trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number) as [number, number, number]);
  const tree = new Set([server.pid]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [pid, ppid] of rows) if (tree.has(ppid) && !tree.has(pid)) { tree.add(pid); grew = true; }
  }
  return rows.filter(([pid]) => tree.has(pid)).reduce((a, [, , rss]) => a + rss, 0) / 1024;
}

async function upload(propertyId: string, data: Buffer) {
  const res = await fetch(`${BASE}/api/admin/photos?propertyId=${propertyId}&uploadId=${crypto.randomUUID()}`, { method: 'POST', headers: { cookie, origin: BASE, 'x-forwarded-for': freshIp() }, body: new Uint8Array(data) });
  await res.arrayBuffer();
  return res.status;
}

async function clean() {
  await env.owner`DELETE FROM audit_log WHERE entity = 'property' AND entity_id IN (SELECT id FROM property WHERE slug LIKE ${PREFIX + '%'})`;
  await env.owner`DELETE FROM property WHERE slug LIKE ${PREFIX + '%'}`;
  await cleanTestData(env);
}

beforeAll(async () => {
  await clean();
  uploads = mkdtempSync(path.join(tmpdir(), 'ac-p7rss-'));
  await makeUser(h.auth, 'p7-rss', 'admin');
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1', UPLOADS_DIR: uploads });
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ email: emailOf('p7-rss'), password: STRONG }) });
  expect(res.status).toBe(200);
  cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}, 300_000);

afterAll(async () => {
  await server?.stop();
  await clean();
  await env.app.end();
  await env.owner.end();
  rmSync(uploads, { recursive: true, force: true });
});

describe('RSS: bazna linija poslije zagrijavanja i 5 paralelnih uploada 12 MP', () => {
  it('mjeri baznu liniju, vrh i priraštaj', async () => {
    const jpeg = (src: string, position: string) => sharp(src).resize(4000, 3000, { fit: 'cover', position }).jpeg({ quality: 95 }).toBuffer();
    const real12 = await Promise.all([jpeg(RAW[0]!, 'centre'), jpeg(RAW[1]!, 'centre'), jpeg(RAW[2]!, 'left'), jpeg(RAW[3]!, 'centre'), jpeg(RAW[2]!, 'right')]);
    const r = await callAction<{ ok: boolean }>(ACTIONS_FILE, 'createPropertyAction', [null, form(validFields({ title: 'P7rss Mjerenje' }))], { base: BASE, dist: DIST, cookie, origin: BASE }) as ActionResponse<{ ok: boolean }>;
    const id = /\/admin\/nekretnine\/([^/?;]+)/.exec(r.redirect ?? '')?.[1] ?? '';
    expect(id).toMatch(/^[0-9a-f-]{36}$/);

    // Zagrijavanje: javne stranice i jedan upload (Sharp/libvips alociraju pri prvom pozivu).
    for (const p of ['/', '/prodaja', '/izdavanje', '/o-nama', '/kontakt']) await (await fetch(BASE + p)).arrayBuffer();
    expect(await upload(id, real12[0]!)).toBe(201);
    await new Promise((res) => setTimeout(res, 1500));
    const baseline = rssMb();

    let peak = baseline;
    const timer = setInterval(() => (peak = Math.max(peak, rssMb())), 30);
    const t0 = Date.now();
    const statuses = await Promise.all(real12.map((b) => upload(id, b)));
    const ms = Date.now() - t0;
    clearInterval(timer);
    peak = Math.max(peak, rssMb());
    await new Promise((res) => setTimeout(res, 1500));
    const after = rssMb();

    mkdirSync(path.dirname(OUT), { recursive: true });
    const prev = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
    writeFileSync(OUT, prev + [
      `Svjež next start (port ${PORT}); zagrijavanje: 5 javnih stranica + 1 upload 12 MP.`,
      `5 paralelnih uploada, pravi JPEG 12 MP (4000×3000), MB: ${real12.map((b) => (b.length / 1048576).toFixed(1)).join(', ')}; statusi: ${statuses.join(', ')}; trajanje ${ms} ms`,
      `RSS servera (proces + djeca): bazna linija ${baseline.toFixed(0)} MB, vrh ${peak.toFixed(0)} MB, priraštaj ${(peak - baseline).toFixed(0)} MB, 1.5 s poslije ${after.toFixed(0)} MB`,
      '',
    ].join('\n'));
    for (const s of statuses) expect([201, 503]).toContain(s);
    expect(peak).toBeLessThan(1500);
  }, 240_000);
});
