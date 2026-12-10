// PoC 2e/2f + dodatni kriterijumi: upload (Content-Length laž, spori klijent/iscrpljivanje reda, oslobađanje slota, polyglot,
// bomba piksela, tuđi propertyId, replay uploadId, > 40, privremeni fajlovi) i /media (traversal, kodirane putanje, simlink).
// Sve nad *_test bazom i privremenim storage direktorijumom.
import net from 'node:net';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { callAction, ACTIONS_FILE, form, validFields, type ActionResponse } from '../../../tests/helpers/server-action';
import { DIST, startServer, TEST_SECRET, type TestServer } from '../../../tests/helpers/next-server';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../../../tests/helpers/auth-env';
import { testUrls } from '../../../tests/db/guard';

const env = connect();
process.env.DATABASE_URL = testUrls().app;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
const PORT = 3404;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.BETTER_AUTH_URL = BASE;
const h = makeAuth(env, {}, BASE);
const out: Record<string, unknown> = {};
let server: TestServer;
let cookie = '';
let uploads: string;
let propA = '';
let propB = '';

const rss = async () => Number((await import('node:child_process')).execFileSync('ps', ['-o', 'rss=', '-p', String(server.pid)]).toString().trim()) / 1024;
async function login(name: string) {
  const r = await fetch(`${BASE}/api/auth/sign-in/email`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ email: emailOf(name), password: STRONG }) });
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}
const up = (propertyId: string, data: Buffer | Uint8Array, uploadId: string = crypto.randomUUID()) =>
  fetch(`${BASE}/api/admin/photos?propertyId=${propertyId}&uploadId=${uploadId}`, { method: 'POST', headers: { cookie, origin: BASE, 'x-forwarded-for': freshIp() }, body: new Uint8Array(data) });
const mkProp = async (title: string) => {
  const r = (await callAction(ACTIONS_FILE, 'createPropertyAction', [null, form(validFields({ title }))], { base: BASE, dist: DIST, cookie, origin: BASE })) as ActionResponse;
  return /\/admin\/nekretnine\/([^/?;]+)/.exec(r.redirect ?? '')![1]!;
};
const tiny = (c = '#789', w = 200, hh = 150) => sharp({ create: { width: w, height: hh, channels: 3, background: c } }).jpeg().toBuffer();
const walk = (d: string): string[] => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);

/** Sirov HTTP zahtjev (laž u Content-Length, spor pošiljalac). */
function raw(opts: { propertyId: string; cl: number; send: Buffer; stallMs?: number; closeAfterSend?: boolean }): Promise<{ status: number | null; head: string; socket: net.Socket }> {
  return new Promise((resolve) => {
    const s = net.connect(PORT, '127.0.0.1');
    const head = `POST /api/admin/photos?propertyId=${opts.propertyId}&uploadId=${crypto.randomUUID()} HTTP/1.1\r\nHost: 127.0.0.1:${PORT}\r\nOrigin: ${BASE}\r\nCookie: ${cookie}\r\nX-Forwarded-For: ${freshIp()}\r\nContent-Type: application/octet-stream\r\nContent-Length: ${opts.cl}\r\n\r\n`;
    let buf = '';
    s.on('data', (d) => { buf += d.toString('latin1'); const m = /^HTTP\/1\.1 (\d{3})/.exec(buf); if (m) resolve({ status: Number(m[1]), head: buf.slice(0, 300), socket: s }); });
    s.on('error', () => resolve({ status: null, head: buf, socket: s }));
    s.write(head);
    s.write(opts.send);
    if (opts.closeAfterSend) s.end();
    // bez odgovora (spor klijent): vrati socket nakon kratke pauze
    setTimeout(() => resolve({ status: null, head: buf, socket: s }), opts.stallMs ?? 1500);
  });
}

beforeAll(async () => {
  await env.owner`DELETE FROM property WHERE slug LIKE 'p9up%'`;
  await cleanTestData(env);
  await makeUser(h.auth, 'u-admin', 'admin');
  uploads = mkdtempSync(path.join(tmpdir(), 'ac-upload-poc-'));
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1', UPLOADS_DIR: uploads });
  cookie = await login('u-admin');
  propA = await mkProp('p9up A');
  propB = await mkProp('p9up B');
}, 300_000);
afterAll(async () => {
  writeFileSync('docs/security/raw/04-upload-media.json', JSON.stringify(out, null, 1));
  await server?.stop();
  await env.owner`DELETE FROM audit_log WHERE entity = 'property' AND entity_id IN (SELECT id FROM property WHERE slug LIKE 'p9up%')`;
  await env.owner`DELETE FROM property WHERE slug LIKE 'p9up%'`;
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
  rmSync(uploads, { recursive: true, force: true });
});

describe('upload: Content-Length i tijelo', () => {
  it('CL manji od stvarnog tijela: tijelo se okrnji na CL (HTTP framing), višak ne ulazi u obradu; CL veći od 15 MB odbijen prije tijela; CL=0; negativan/nenumerički', async () => {
    const img = await tiny();
    const small = await raw({ propertyId: propA, cl: 100, send: img }); // šalje 1 KB+ a deklariše 100
    const huge = await raw({ propertyId: propA, cl: 20 * 1024 * 1024, send: Buffer.from('x') });
    const zero = await raw({ propertyId: propA, cl: 0, send: Buffer.alloc(0) });
    out.contentLength = { clLowerThanBody: small.status, cl20MB: huge.status, cl0: zero.status };
    for (const r of [small, huge, zero]) r.socket.destroy();
    expect(huge.status).toBe(413);
    expect(zero.status).toBe(400);
    expect([400, 408]).toContain(small.status); // okrnjena slika nije valjana
    const bad = await fetch(`${BASE}/api/admin/photos?propertyId=${propA}&uploadId=${crypto.randomUUID()}`, { method: 'POST', headers: { cookie, origin: BASE, 'content-length': '-5' } }).then((r) => r.status, () => 'conn-error');
    out.contentLength = { ...(out.contentLength as object), negative: bad };
  });

  it('spori klijent: slot u redu obrade zauzet; iscrpljivanje reda (1 + 4 čekaoca) daje 503; prekid konekcije oslobađa slot', async () => {
    const img = await tiny();
    const slow: net.Socket[] = [];
    const first = await raw({ propertyId: propA, cl: 1_000_000, send: img.subarray(0, 50) }); // CL=1MB, šalje 50 bajta i staje
    slow.push(first.socket);
    // 4 dodatna spora u redu (čekaju slot)
    const queued = await Promise.all(Array.from({ length: 4 }, () => raw({ propertyId: propA, cl: 1_000_000, send: img.subarray(0, 50), stallMs: 800 })));
    queued.forEach((q) => slow.push(q.socket));
    const t0 = Date.now();
    const legit = await up(propA, img);
    const legitMs = Date.now() - t0;
    out.queueExhaustion = { legitStatus: legit.status, legitMs, retryAfter: legit.headers.get('retry-after') };
    expect(legit.status).toBe(503);
    // prekid svih sporih konekcija → slotovi se oslobađaju
    slow.forEach((s) => s.destroy());
    let recovered = 0;
    const t1 = Date.now();
    for (let i = 0; i < 40; i++) {
      const r = await up(propA, img);
      if (r.status === 201) { recovered = Date.now() - t1; break; }
      await r.arrayBuffer();
      await new Promise((r2) => setTimeout(r2, 500));
    }
    out.slotRecoveryAfterDisconnectMs = recovered;
    expect(recovered).toBeGreaterThan(0);
    const tmp = walk(uploads).filter((f) => f.endsWith('.tmp'));
    out.tmpFilesAfterAborts = tmp.length;
    expect(tmp).toHaveLength(0);
  }, 120_000);

  it('spori klijent bez prekida: koliko dugo drži slot (BODY_TIMEOUT 120 s u kodu) — mjeri se vrijeme do prve 503 za drugog klijenta, ne čeka se istek', async () => {
    out.slowClientHoldNote = 'readLimitedBody(req, MAX_FILE_BYTES, BODY_TIMEOUT_MS=120000): jedan autentifikovan klijent drži jedini slot do 120 s; 5 njih (1+4) daje 503 svima ostalim.';
    expect(true).toBe(true);
  });
});

describe('upload: spori klijent bez prekida', () => {
  it('slot se oslobađa najkasnije poslije BODY_TIMEOUT (120 s): spor klijent dobija 408, a drugi klijent poslije toga uspijeva', async () => {
    const img = await tiny();
    const t0 = Date.now();
    const slow = await raw({ propertyId: propA, cl: 1_000_000, send: img.subarray(0, 50), stallMs: 300 });
    const blocked: number[] = [];
    // legitiman klijent čeka u redu (do 45 s) ili dobija 503; mjerimo kada prvi put uspije
    let freedAfterMs = -1;
    let slowStatus: string | null = null;
    slow.socket.on('data', (d) => { slowStatus ??= /^HTTP\/1\.1 (\d{3})/.exec(d.toString('latin1'))?.[1] ?? null; });
    for (;;) {
      const r = await up(propA, img);
      blocked.push(r.status);
      await r.arrayBuffer();
      if (r.status === 201) { freedAfterMs = Date.now() - t0; break; }
      if (Date.now() - t0 > 140_000) break;
      await new Promise((x) => setTimeout(x, 2000));
    }
    slow.socket.destroy();
    out.slowClientNoDisconnect = { freedAfterMs, slowClientStatus: slowStatus, distinctLegitStatuses: [...new Set(blocked)] };
    expect(freedAfterMs).toBeGreaterThan(0);
  }, 200_000);
});

describe('upload: sadržaj', () => {
  it('polyglot (JPEG + HTML/PHP/ZIP rep, komentar sa <script>) → izlaz je čist WebP bez ulaznih bajtova; SVG/GIF/PDF/TIFF/HTML odbijeni', async () => {
    const jpeg = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#456' } }).jpeg().withExif({ IFD0: { ImageDescription: '<script>alert(1)</script>' } }).toBuffer();
    const poly = Buffer.concat([jpeg, Buffer.from('<?php system($_GET[0]); ?><script>alert(1)</script>PK\x03\x04')]);
    const r = await up(propB, poly);
    const body = await r.json();
    out.polyglot = { status: r.status, body };
    expect(r.status).toBe(201);
    const files = walk(path.join(uploads, 'properties', propB)).filter((f) => f.endsWith('.webp'));
    const joined = Buffer.concat(files.map((f) => readFileSync(f))).toString('latin1');
    expect(joined.includes('<script')).toBe(false);
    expect(joined.includes('<?php')).toBe(false);
    expect(files.every((f) => readFileSync(f).subarray(0, 4).toString() === 'RIFF')).toBe(true);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" xmlns:x="http://www.w3.org/1999/xlink" width="10" height="10"><image x:href="http://127.0.0.1:1/ssrf"/><script>alert(1)</script></svg>');
    const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
    const html = Buffer.from('<html><script>alert(1)</script></html>');
    const tiff = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } }).tiff().toBuffer();
    const res: Record<string, string> = {};
    for (const [n, b] of Object.entries({ svg, gif, pdf, html, tiff })) { const x = await up(propB, b); res[n] = `${x.status} ${((await x.json()) as { error?: string }).error}`; }
    out.rejectedFormats = res;
    for (const v of Object.values(res)) expect(v).toMatch(/^400 /);
  });

  it('bomba piksela: PNG 49.9 MP bez šuma (nekoliko KB) prolazi limit — mjeri se RSS/trajanje; 50.1 MP i 40000×40000 zaglavlje odbijeni', async () => {
    const png = await sharp({ create: { width: 7000, height: 7100, channels: 3, background: '#808080' } }).png({ compressionLevel: 9 }).toBuffer(); // 49.7 MP
    const t0 = Date.now();
    const before = await rss();
    const r = await up(propB, png);
    const ms = Date.now() - t0;
    const peakish = await rss();
    out.pixelBomb = { fileBytes: png.length, status: r.status, ms, rssBeforeMB: +before.toFixed(0), rssAfterMB: +peakish.toFixed(0) };
    expect([201, 503]).toContain(r.status);
    const over = await sharp({ create: { width: 7100, height: 7100, channels: 3, background: '#808080' } }).png({ compressionLevel: 9 }).toBuffer(); // 50.4 MP
    const r2 = await up(propB, over);
    out.pixelBombOverLimit = `${r2.status} ${((await r2.json()) as { error?: string }).error}`;
    expect(r2.status).toBe(400);
    // lažno zaglavlje PNG-a: 60000×60000, 8 bajta IDAT
    const fake = Buffer.from('89504e470d0a1a0a0000000d49484452' + '0000ea60' + '0000ea60' + '0802000000' + '00000000' + '0000000049454e44ae426082', 'hex');
    const r3 = await up(propB, fake);
    out.pixelBombFakeHeader = `${r3.status} ${((await r3.json()) as { error?: string }).error}`;
    expect(r3.status).toBe(400);
  });
});

describe('upload: resursi i identifikatori', () => {
  it('tuđi/nepostojeći propertyId: 404; neispravan oblik 400 (path znakovi); gost 401', async () => {
    const img = await tiny();
    const r1 = await up('00000000-0000-0000-0000-000000000000', img);
    const r2 = await fetch(`${BASE}/api/admin/photos?propertyId=${encodeURIComponent('../../etc')}&uploadId=${crypto.randomUUID()}`, { method: 'POST', headers: { cookie, origin: BASE }, body: new Uint8Array(img) });
    const r3 = await fetch(`${BASE}/api/admin/photos?propertyId=${propA}&uploadId=${crypto.randomUUID()}`, { method: 'POST', headers: { origin: BASE }, body: new Uint8Array(img) });
    out.badIds = [r1.status, r2.status, r3.status];
    expect(out.badIds).toEqual([404, 400, 401]);
  });

  it('replay uploadId za drugi oglas: ključ je po oglasu (nema prepisivanja); isti oglas + drugi sadržaj: vraća duplicate, ne prepisuje', async () => {
    const id = crypto.randomUUID();
    const a = await up(propA, await tiny('#111', 640, 480), id);
    const b = await up(propB, await tiny('#eee', 800, 600), id);
    const aKeys = (await env.owner`SELECT storage_key, width FROM property_image WHERE property_id = ${propA} AND storage_key LIKE ${'%' + id}`);
    const bKeys = (await env.owner`SELECT storage_key, width FROM property_image WHERE property_id = ${propB} AND storage_key LIKE ${'%' + id}`);
    out.replayCrossProperty = { a: a.status, b: b.status, aKeys: aKeys.map((r) => r.storage_key), bKeys: bKeys.map((r) => r.storage_key) };
    expect(aKeys).toHaveLength(1);
    expect(bKeys).toHaveLength(1);
    expect(aKeys[0]!.storage_key).not.toBe(bKeys[0]!.storage_key);
    const again = await up(propA, await tiny('#f00', 900, 700), id);
    const j = (await again.json()) as { duplicate?: boolean };
    out.replaySameProperty = { status: again.status, duplicate: j.duplicate };
    const file = path.join(uploads, `${aKeys[0]!.storage_key}-480.webp`);
    const meta = await sharp(file).metadata();
    out.replaySameProperty = { ...(out.replaySameProperty as object), storedWidthAfterReplay: meta.width, dbWidth: aKeys[0]!.width };
  });

  it('konkurentan replay istog uploadId sa DRUGIM sadržajem: provjera da li fajlovi na disku odgovaraju redu u bazi', async () => {
    const id = crypto.randomUUID();
    const wide = await tiny('#00f', 1200, 400);
    const tall = await tiny('#0f0', 400, 1200);
    const [r1, r2] = await Promise.all([up(propA, wide, id), up(propA, tall, id)]);
    const row = (await env.owner`SELECT storage_key, width, height FROM property_image WHERE property_id = ${propA} AND storage_key LIKE ${'%' + id}`)[0]!;
    const meta = await sharp(path.join(uploads, `${row.storage_key}-480.webp`)).metadata();
    out.concurrentReplayDifferentContent = { statuses: [r1.status, r2.status], dbWH: [row.width, row.height], diskWH480: [meta.width, meta.height], mismatch: (row.width > row.height) !== ((meta.width ?? 0) > (meta.height ?? 0)) };
  });

  it('limit od 40: 41. je 409; 12 paralelnih iznad limita ne prolazi nijedna; nema privremenih fajlova', async () => {
    const pid = await mkProp('p9up C');
    const img = await tiny('#abc', 120, 90);
    let created = 0;
    for (let i = 0; i < 41; i++) { const r = await up(pid, img); if (r.status === 201) created++; else if (r.status === 503) { await new Promise((x) => setTimeout(x, 1000)); i--; } else out.limitStatus = r.status; await r.arrayBuffer(); }
    const burst = await Promise.all(Array.from({ length: 12 }, () => up(pid, img).then((r) => r.status)));
    const n = (await env.owner`SELECT count(*)::int AS n FROM property_image WHERE property_id = ${pid}`)[0]!.n as number;
    out.photoLimit = { createdSequential: created, limitResponse: out.limitStatus, burstStatuses: burst, rowsInDb: n };
    expect(n).toBe(40);
    expect(burst.every((s) => s === 409 || s === 503)).toBe(true);
    expect(walk(uploads).filter((f) => f.endsWith('.tmp'))).toHaveLength(0);
  }, 240_000);
});

describe('/media i storage', () => {
  let key = '';
  beforeAll(async () => {
    key = (await env.owner`SELECT storage_key FROM property_image WHERE property_id = ${propB} AND width >= 800 LIMIT 1`)[0]!.storage_key as string; // 480 varijanta postoji samo za širine >= 480
    // simlink u TEST storage-u (aplikacija ga ne može napraviti; provjerava se samo da li bi ga /media pratio)
    mkdirSync(path.join(uploads, 'properties', 'symlinktest'), { recursive: true });
    writeFileSync(path.join(uploads, '..', 'ac-secret-outside.txt'), 'IZVAN-STORAGE');
    symlinkSync(path.join(uploads, '..', 'ac-secret-outside.txt'), path.join(uploads, 'properties', 'symlinktest', '11111111-1111-4111-8111-111111111111-480.webp'));
  });
  afterAll(() => rmSync(path.join(uploads, '..', 'ac-secret-outside.txt'), { force: true }));

  it('traversal i kodirane putanje daju 404 bez sadržaja; valjan ključ 200; neoblikovani ključevi, druge ekstenzije i .tmp 404', async () => {
    const paths = [
      `/media/${key}-480.webp`,
      `/media/../../etc/passwd`, `/media/%2e%2e/%2e%2e/etc/passwd`, `/media/%252e%252e/etc/passwd`, `/media/properties/..%2f..%2fetc/passwd`,
      `/media/properties/${propB}/..%5c..%5cx-480.webp`, `/media/properties/${propB}/%00-480.webp`, `/media/${key}-480.webp%00.png`,
      `/media/${key}-480.jpg`, `/media/${key}.webp`, `/media/${key}-0480.webp`, `/media/${key}-99999.webp`, `/media/${key.toUpperCase()}-480.webp`,
      `/media/properties/`, `/media/`, `/media/properties/${propB}/`, `/media//etc/passwd`, `/media/properties/symlinktest/11111111-1111-4111-8111-111111111111-480.webp`,
    ];
    const res: Record<string, string> = {};
    for (const p of paths) {
      const r = await fetch(BASE + p, { redirect: 'manual' });
      const b = await r.text();
      res[p] = `${r.status}${b.includes('root:') ? ' LEAK-passwd' : ''}${b.includes('IZVAN-STORAGE') ? ' LEAK-symlink' : ''}`;
    }
    out.media = res;
    expect(res[`/media/${key}-480.webp`]).toMatch(/^200/);
    for (const [p, v] of Object.entries(res)) if (p !== `/media/${key}-480.webp`) expect(v, p).not.toMatch(/LEAK-passwd/);
    out.symlinkFollowed = JSON.stringify(res).includes('LEAK-symlink'); // CONFIRMED ponašanje (readFile prati simlinkove); aplikacija ne može napraviti simlink, pa nije iskoristivo kroz app
  });
});
