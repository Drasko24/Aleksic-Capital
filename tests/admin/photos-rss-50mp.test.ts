// Faza 8: RSS za upload od ~50 MP na SVJEŽEM serveru (bazna linija, vrh, priraštaj), ponovljene serije uploada sa RSS-om
// poslije završetka obrade (curenje memorije) i konkurentno `scripts/orphans.mjs --delete` dok traje upload
// (aktivni upload nikad nije obrisan). Izlaz: docs/plans/raw/phase-8-memory.txt.
import { execFileSync, execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { callAction, ACTIONS_FILE, form, validFields, type ActionResponse } from '../helpers/server-action';
import { DIST, startServer, type TestServer } from '../helpers/next-server';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../helpers/auth-env';
import { testUrls } from '../db/guard';

const run = promisify(execFile);
const env = connect();
const PORT = 3363;
const BASE = `http://127.0.0.1:${PORT}`;
const PREFIX = 'p8rss';
const OUT = 'docs/plans/raw/phase-8-memory.txt';
const RAW = ['horizontal1.jpg', 'horizontal2.jpg', 'horizontal3.jpeg', 'horizontal4.jpeg'].map((f) => path.join('docs/assets/raw', f));
const h = makeAuth(env, {}, BASE);
const APP_URL = testUrls().app; // guard; URL se nikad ne ispisuje

let server: TestServer;
let cookie = '';
let uploads: string;
const lines: string[] = [];
const log = (s: string) => {
  lines.push(s);
  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(OUT, lines.join('\n') + '\n');
};

function rssMb(): number {
  const rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,rss=']).toString().trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number) as [number, number, number]);
  const tree = new Set([server.pid]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [pid, ppid] of rows) if (tree.has(ppid) && !tree.has(pid)) { tree.add(pid); grew = true; }
  }
  return rows.filter(([pid]) => tree.has(pid)).reduce((a, [, , rss]) => a + rss, 0) / 1024;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function upload(propertyId: string, data: Buffer) {
  const res = await fetch(`${BASE}/api/admin/photos?propertyId=${propertyId}&uploadId=${crypto.randomUUID()}`, { method: 'POST', headers: { cookie, origin: BASE, 'x-forwarded-for': freshIp() }, body: new Uint8Array(data) });
  await res.arrayBuffer();
  return res.status;
}
async function newProperty(title: string) {
  const r = (await callAction<{ ok: boolean }>(ACTIONS_FILE, 'createPropertyAction', [null, form(validFields({ title }))], { base: BASE, dist: DIST, cookie, origin: BASE })) as ActionResponse<{ ok: boolean }>;
  const id = /\/admin\/nekretnine\/([^/?;]+)/.exec(r.redirect ?? '')?.[1] ?? '';
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  return id;
}
/** JPEG zadatih dimenzija iz prave fotografije; kvalitet se spušta dok ne stane ispod limita od 15 MB. */
async function jpegOf(src: string, w: number, h2: number, position = 'centre') {
  for (const q of [85, 70, 55, 40]) {
    const buf = await sharp(src).resize(w, h2, { fit: 'cover', position }).jpeg({ quality: q }).toBuffer();
    if (buf.length < 14.5 * 1024 * 1024) return buf;
  }
  throw new Error('JPEG ne staje u 15 MB');
}

async function clean() {
  await env.owner`DELETE FROM audit_log WHERE entity = 'property' AND entity_id IN (SELECT id FROM property WHERE slug LIKE ${PREFIX + '%'})`;
  await env.owner`DELETE FROM property WHERE slug LIKE ${PREFIX + '%'}`;
  await cleanTestData(env);
}

beforeAll(async () => {
  await clean();
  uploads = mkdtempSync(path.join(tmpdir(), 'ac-p8rss-'));
  await makeUser(h.auth, 'p8-rss', 'admin');
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1', UPLOADS_DIR: uploads });
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ email: emailOf('p8-rss'), password: STRONG }) });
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

describe('RSS: jedan upload od ~50 MP na svježem serveru', () => {
  it('bazna linija (svjež start i poslije zagrijavanja), vrh, priraštaj i stanje poslije obrade', async () => {
    const big = await jpegOf(RAW[0]!, 8000, 6250); // 50.0 MP
    const meta = await sharp(big).metadata();
    expect((meta.width ?? 0) * (meta.height ?? 0)).toBeGreaterThan(49_000_000);
    const id = await newProperty('P8rss Jedan 50MP');
    log(`Svjež next start (port ${PORT}). JPEG ${meta.width}×${meta.height} (${((meta.width! * meta.height!) / 1e6).toFixed(1)} MP), ${(big.length / 1048576).toFixed(1)} MB.`);
    await sleep(1500);
    const fresh = rssMb();
    for (const p of ['/', '/prodaja', '/izdavanje', '/o-nama', '/kontakt']) await (await fetch(BASE + p)).arrayBuffer();
    await sleep(1500);
    const warm = rssMb();

    let peak = warm;
    const timer = setInterval(() => (peak = Math.max(peak, rssMb())), 25);
    const t0 = Date.now();
    const status = await upload(id, big);
    const ms = Date.now() - t0;
    clearInterval(timer);
    peak = Math.max(peak, rssMb());
    await sleep(3000);
    const after = rssMb();
    log(`RSS servera (proces + djeca): svjež start ${fresh.toFixed(0)} MB; poslije zagrijavanja (5 javnih stranica) ${warm.toFixed(0)} MB.`);
    log(`Upload 1 × ~50 MP: status ${status}, ${ms} ms. VRH ${peak.toFixed(0)} MB, PRIRAŠTAJ (vrh − zagrijana bazna) ${(peak - warm).toFixed(0)} MB, 3 s poslije obrade ${after.toFixed(0)} MB.`);
    expect(status).toBe(201);
    expect(peak).toBeLessThan(2000);
  }, 240_000);
});

describe('ponovljene serije uploada i RSS poslije završetka obrade', () => {
  it('5 serija (2 × 50 MP slijedno + 5 × 12 MP paralelno): RSS poslije svake serije ne raste monotono bez granice', async () => {
    const big = [await jpegOf(RAW[1]!, 8000, 6250), await jpegOf(RAW[2]!, 8000, 6250, 'left')];
    const small = await Promise.all([RAW[0]!, RAW[1]!, RAW[2]!, RAW[3]!, RAW[2]!].map((s, i) => jpegOf(s, 4000, 3000, i % 2 ? 'left' : 'centre')));
    const settled: number[] = [];
    let globalPeak = 0;
    for (let round = 1; round <= 5; round++) {
      const id = await newProperty(`P8rss Serija ${round}`);
      const timer = setInterval(() => (globalPeak = Math.max(globalPeak, rssMb())), 40);
      const codes: number[] = [];
      for (const b of big) codes.push(await upload(id, b));
      codes.push(...(await Promise.all(small.map((b) => upload(id, b)))));
      clearInterval(timer);
      await sleep(3000); // obrada je završena; RSS se mjeri u mirovanju
      settled.push(rssMb());
      for (const c of codes) expect([201, 503], `serija ${round}: ${codes.join(',')}`).toContain(c);
      log(`Serija ${round}: statusi ${codes.join(',')}; RSS 3 s poslije obrade ${settled.at(-1)!.toFixed(0)} MB`);
    }
    const growthAfterFirst = settled[4]! - settled[0]!;
    log(`RSS u mirovanju po serijama (MB): ${settled.map((v) => v.toFixed(0)).join(' → ')}; rast serija 1→5: ${growthAfterFirst.toFixed(0)} MB; vrh tokom serija ${globalPeak.toFixed(0)} MB.`);
    expect(growthAfterFirst, 'RSS u mirovanju raste između serija 1 i 5 (sumnja na curenje)').toBeLessThan(200);
    expect(globalPeak).toBeLessThan(2000);
  }, 600_000);
});

describe('konkurentno orphans.mjs --delete dok traje upload', () => {
  it('aktivni upload nikad nije obrisan; stvarni (stari) orphan jeste', async () => {
    const id = await newProperty('P8rss Orphans');
    const dir = path.join(uploads, 'properties', id);
    mkdirSync(dir, { recursive: true });
    const planted = path.join(dir, `${crypto.randomUUID()}-640.webp`); // pravi orphan: nema reda u bazi, star 2 h
    writeFileSync(planted, 'orphan');
    const old = new Date(Date.now() - 2 * 3600_000);
    utimesSync(planted, old, old);
    const big = [await jpegOf(RAW[3]!, 8000, 6250), await jpegOf(RAW[0]!, 8000, 6250, 'right'), await jpegOf(RAW[1]!, 8000, 6250, 'left')];

    let uploading = true;
    const codes: number[] = [];
    const uploads$ = (async () => {
      for (const b of big) codes.push(await upload(id, b));
      uploading = false;
    })();
    let runs = 0;
    let deletedTotal = 0;
    let duringUpload = 0;
    const scriptEnv = { ...process.env, DATABASE_URL: APP_URL, UPLOADS_DIR: uploads };
    while (uploading || runs < 3) {
      const wasUploading = uploading;
      const { stdout } = await run(process.execPath, ['scripts/orphans.mjs', '--delete', '--min-age-minutes=5'], { env: scriptEnv }).catch((e) => ({ stdout: String(e.stdout ?? '') }));
      runs++;
      if (wasUploading) duringUpload++;
      deletedTotal += Number(/Obrisano: (\d+)/.exec(stdout)?.[1] ?? 0);
    }
    await uploads$;
    log(`Orphans --delete: ${runs} pokretanja (${duringUpload} dok je upload trajao); statusi uploada ${codes.join(',')}; ukupno obrisano ${deletedTotal} (planirani stari orphan).`);
    expect(codes).toEqual([201, 201, 201]);
    expect(duringUpload).toBeGreaterThanOrEqual(3);
    expect(existsSync(planted), 'stari orphan treba biti obrisan (dokaz da skripta stvarno briše)').toBe(false);
    expect(deletedTotal).toBe(1); // ništa osim planiranog orphana
    // svaki red u bazi ima sve fajlove: dry-run izlazi sa 0 (3 = nedostaju fajlovi)
    const { stdout } = await run(process.execPath, ['scripts/orphans.mjs'], { env: scriptEnv });
    expect(stdout).toMatch(/Redovi u bazi bez fajlova: 0/);
    const rows = await env.owner`SELECT storage_key FROM property_image WHERE property_id = ${id}`;
    expect(rows).toHaveLength(3);
    expect(readdirSync(dir).length).toBeGreaterThanOrEqual(3 * 3);
  }, 300_000);
});
