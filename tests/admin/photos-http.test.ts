// Faza 6: upload i upravljanje fotografijama kroz PRAVI `next start` (.next-test, *_test baza), stvarna sesija, PRAVE
// fotografije (originali klijenta iz docs/assets/raw, smanjeni na 12 MP JPEG). Pokriva: auth/Origin (uklj. drugu šemu),
// admission prije tijela, 14 MB prolazi / 15 MB+ ne, HEIC, idempotentnost, objava otključana + zaključana bez fotografije,
// prvi javni zahtjev poslije uploada/redosljeda/brisanja, zabrana brisanja posljednje fotografije objavljenog oglasa,
// audit, 5 paralelnih uploada 12 MP (statusi + peak RSS u test-results/phase-6-memory.txt) i preljev reda (503 + Retry-After).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { callAction, ACTIONS_FILE, form, validFields, type ActionResponse } from '../helpers/server-action';
import { DIST, startServer, type TestServer } from '../helpers/next-server';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../helpers/auth-env';

const env = connect();
const PORT = 3361;
const BASE = `http://127.0.0.1:${PORT}`;
const PHOTO_ACTIONS = 'src/app/admin/nekretnine/photo-actions.ts';
const PREFIX = 'p6http';
const MEM_OUT = 'test-results/phase-6-memory.txt';
const RAW = ['horizontal1.jpg', 'horizontal2.jpg', 'horizontal3.jpeg', 'horizontal4.jpeg'].map((f) => path.join('docs/assets/raw', f));

let server: TestServer;
let cookie = '';
let uploads: string;
let fix: string;
const h = makeAuth(env, {}, BASE);
const uuid = () => crypto.randomUUID();

interface State { ok: boolean; message?: string; warning?: string; id?: string }
const act = (file: string, name: string, args: unknown[], o: { origin?: string | null; cookie?: string | null } = {}): Promise<ActionResponse<State>> =>
  callAction<State>(file, name, args, { base: BASE, dist: DIST, cookie: o.cookie === null ? undefined : (o.cookie ?? cookie), origin: o.origin });

async function login(name: string): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ email: emailOf(name), password: STRONG }) });
  expect(res.status).toBe(200);
  return res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}
const row = async (id: string) => (await env.owner`SELECT * FROM property WHERE id = ${id}`)[0];
const images = (id: string) => env.owner`SELECT id, storage_key, position FROM property_image WHERE property_id = ${id} ORDER BY position`;
const actions = async (id: string) => (await env.owner`SELECT action FROM audit_log WHERE entity = 'property' AND entity_id = ${id} ORDER BY id`).map((r) => r.action as string);
const filesOf = (id: string) => (existsSync(path.join(uploads, 'properties', id)) ? readdirSync(path.join(uploads, 'properties', id)) : []);

async function newDraft(title: string): Promise<string> {
  const r = await act(ACTIONS_FILE, 'createPropertyAction', [null, form(validFields({ title }))]);
  const id = /\/admin\/nekretnine\/([^/?;]+)/.exec(r.redirect ?? '')?.[1] ?? '';
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  return id;
}

interface Up { status: number; body: Record<string, unknown>; retryAfter: string | null }
async function upload(propertyId: string, data: Buffer | null, o: { uploadId?: string; cookie?: string | null; origin?: string | null; chunked?: boolean } = {}): Promise<Up> {
  const headers: Record<string, string> = { 'x-forwarded-for': freshIp() };
  if (o.cookie !== null) headers.cookie = o.cookie ?? cookie;
  if (o.origin !== null) headers.origin = o.origin ?? BASE;
  let body: BodyInit | undefined;
  const init: RequestInit & { duplex?: 'half' } = { method: 'POST', headers };
  if (data && o.chunked) {
    body = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(data)); c.close(); } });
    init.duplex = 'half';
  } else if (data) body = new Uint8Array(data);
  init.body = body;
  const res = await fetch(`${BASE}/api/admin/photos?propertyId=${propertyId}&uploadId=${o.uploadId ?? uuid()}`, init);
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, unknown>, retryAfter: res.headers.get('retry-after') };
}

/** Zbir RSS-a (MB) procesa servera i njegove djece. */
function rssMb(): number {
  const rowsPs = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,rss=']).toString().trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number) as [number, number, number]);
  const tree = new Set([server.pid]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [pid, ppid] of rowsPs) if (tree.has(ppid) && !tree.has(pid)) {
        tree.add(pid);
        grew = true;
      }
  }
  return rowsPs.filter(([pid]) => tree.has(pid)).reduce((a, [, , rss]) => a + rss, 0) / 1024;
}
async function withPeakRss<T>(work: () => Promise<T>) {
  const before = rssMb();
  let peak = before;
  const timer = setInterval(() => (peak = Math.max(peak, rssMb())), 40);
  const t0 = Date.now();
  try {
    return { result: await work(), before, peak: Math.max(peak, rssMb()), ms: Date.now() - t0 };
  } finally {
    clearInterval(timer);
  }
}

/** Pravi JPEG iz pravog originala, tačno 4000×3000 (12 MP). */
const jpeg12mp = (src: string, position: string) => sharp(src).resize(4000, 3000, { fit: 'cover', position }).jpeg({ quality: 95 }).toBuffer();

async function clean() {
  await env.owner`DELETE FROM audit_log WHERE entity = 'property' AND entity_id IN (SELECT id FROM property WHERE slug LIKE ${PREFIX + '%'})`;
  await env.owner`DELETE FROM property WHERE slug LIKE ${PREFIX + '%'}`;
  await cleanTestData(env);
}

let real12: Buffer[];
let big14: Buffer;

beforeAll(async () => {
  await clean();
  rmSync(MEM_OUT, { force: true });
  uploads = mkdtempSync(path.join(tmpdir(), 'ac-p6http-'));
  fix = mkdtempSync(path.join(tmpdir(), 'ac-p6fix-'));
  // 5 pravih fotografija 12 MP (4 originala + drugi kadar jednog od njih)
  real12 = await Promise.all([jpeg12mp(RAW[0]!, 'centre'), jpeg12mp(RAW[1]!, 'centre'), jpeg12mp(RAW[2]!, 'left'), jpeg12mp(RAW[3]!, 'centre'), jpeg12mp(RAW[2]!, 'right')]);
  for (const [i, b] of real12.entries()) writeFileSync(path.join(fix, `real12-${i}.jpg`), b);
  // ~14 MB: pravi original (horizontal4, 19 MP) povećan na ~22 MP i kodiran u najvišem kvalitetu (4:4:4); širina se bira da veličina
  // upadne u 13.3–14.9 MB. (Samo kodiranje originala na istoj rezoluciji daje 6–7 MB, pa je potrebna veća rezolucija.)
  const meta = await sharp(RAW[3]!).metadata();
  for (const w of [6430, 6380, 6480, 6330, 6530, 6280, 6580]) {
    big14 = await sharp(RAW[3]!).resize(w, Math.round((w * meta.height!) / meta.width!), { kernel: 'lanczos3' }).jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer();
    if (big14.length >= 13.3 * 1024 * 1024 && big14.length < 14.9 * 1024 * 1024) break;
  }
  await makeUser(h.auth, 'p6-admin', 'admin');
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1', UPLOADS_DIR: uploads });
  cookie = await login('p6-admin');
}, 300_000);

afterAll(async () => {
  await server?.stop();
  await clean();
  await env.app.end();
  await env.owner.end();
  rmSync(uploads, { recursive: true, force: true });
  rmSync(fix, { recursive: true, force: true });
});

describe('autentifikacija, Origin i admission prije tijela', () => {
  it('gost 401, tuđi/izostavljen Origin 403, DRUGA ŠEMA istog hosta 403 (Route Handler)', async () => {
    const id = await newDraft('P6http Auth');
    const tiny = real12[0]!.subarray(0, 1000);
    expect((await upload(id, tiny, { cookie: null })).status).toBe(401);
    expect((await upload(id, tiny, { origin: 'http://evil.example' })).status).toBe(403);
    expect((await upload(id, tiny, { origin: 'null' })).status).toBe(403);
    expect((await upload(id, tiny, { origin: null })).status).toBe(403);
    expect((await upload(id, tiny, { origin: `https://127.0.0.1:${PORT}` })).status).toBe(403); // ista host:port, druga šema
    expect(await images(id)).toHaveLength(0);
  });

  it('Server Action sa Origin-om iste adrese a druge šeme je odbijena (Next provjerava samo host; authz sloj šemu)', async () => {
    const before = (await env.owner`SELECT count(*)::int AS n FROM property WHERE title LIKE 'P6http%'`)[0]!.n as number;
    const bad = await act(ACTIONS_FILE, 'createPropertyAction', [null, form(validFields({ title: 'P6http Druga sema' }))], { origin: `https://127.0.0.1:${PORT}` });
    expect(bad.redirect).toBeNull();
    expect(bad.value?.ok ?? false).toBe(false);
    expect((await env.owner`SELECT count(*)::int AS n FROM property WHERE title LIKE 'P6http%'`)[0]!.n).toBe(before);
    const good = await act(ACTIONS_FILE, 'createPropertyAction', [null, form(validFields({ title: 'P6http Ispravna sema' }))]);
    expect(good.redirect).toMatch(/\/admin\/nekretnine\//);
  });

  it('neispravni parametri 400, nepostojeći oglas 404, bez Content-Length 411, preko 15 MB 413 (bez obrade)', async () => {
    const id = await newDraft('P6http Parametri');
    const r = await fetch(`${BASE}/api/admin/photos?propertyId=${id}&uploadId=nije-uuid`, { method: 'POST', headers: { cookie, origin: BASE }, body: new Uint8Array(10) });
    expect(r.status).toBe(400);
    expect((await upload('ne-postoji-oglas', real12[0]!)).status).toBe(404);
    expect((await upload(id, real12[0]!, { chunked: true })).status).toBe(411);
    const huge = await upload(id, Buffer.alloc(15 * 1024 * 1024 + 1, 1));
    expect(huge.status).toBe(413);
    expect(await images(id)).toHaveLength(0);
    expect(filesOf(id)).toEqual([]);
  });
});

describe('prihvatanje: 14 MB prolazi, loši formati su odbijeni jasnom porukom', () => {
  it('stvarna fotografija od ~14 MB prolazi cijeli pipeline; varijante se poslužuju; nema EXIF/GPS', async () => {
    expect(big14.length).toBeGreaterThan(13 * 1024 * 1024);
    expect(big14.length).toBeLessThan(15 * 1024 * 1024);
    const id = await newDraft('P6http Veliki');
    const r = await upload(id, big14);
    expect(r.status).toBe(201);
    const [img] = await images(id);
    expect(img).toBeTruthy();
    const key = img!.storage_key as string;
    const files = filesOf(id).filter((f) => f.endsWith('.webp'));
    expect(files.length).toBe(6); // 480, 640, 960, 1440, 1920, 2560
    const media = await fetch(`${BASE}/media/${key}-1440.webp`);
    expect(media.status).toBe(200);
    expect(media.headers.get('content-type')).toBe('image/webp');
    const meta = await sharp(Buffer.from(await media.arrayBuffer())).metadata();
    expect([meta.format, meta.width, meta.exif, meta.hasProfile ? 'icc' : 'noicc'].slice(0, 3)).toEqual(['webp', 1440, undefined]);
  });

  it('HEIC, tekst i PNG: HEIC i tekst 400 sa porukom, PNG prolazi; ništa neispravno nije upisano', async () => {
    const id = await newDraft('P6http Formati');
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(40)]);
    const a = await upload(id, heic);
    expect(a.status).toBe(400);
    expect(a.body).toMatchObject({ error: 'heic', message: expect.stringMatching(/HEIC/) });
    const b = await upload(id, Buffer.from('ovo nije fotografija'));
    expect([b.status, b.body.error]).toEqual([400, 'corrupt']);
    expect(await images(id)).toHaveLength(0);
    const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#335' } }).png().toBuffer();
    expect((await upload(id, png)).status).toBe(201);
  });

  it('ponovljen zahtjev sa istim uploadId (izgubljen odgovor) ne duplira fotografiju', async () => {
    const id = await newDraft('P6http Idempotent');
    const uploadId = uuid();
    const a = await upload(id, real12[0]!, { uploadId });
    const b = await upload(id, real12[0]!, { uploadId });
    expect([a.status, b.status, b.body.duplicate, b.body.id === a.body.id]).toEqual([201, 200, true, true]);
    expect(await images(id)).toHaveLength(1);
    expect(filesOf(id).filter((f) => f.endsWith('.webp')).length).toBe(6); // širina 4000 px: 480, 640, 960, 1440, 1920, 2560
  }, 60_000);

  it('limit od 40: 41. fotografija je 409 i klijent dobija odgovor i uz potpuno tijelo od 12 MP', async () => {
    const id = await newDraft('P6http Limit');
    for (let i = 0; i < 40; i++) {
      await env.owner`INSERT INTO property_image (property_id, storage_key, width, height, alt, position) VALUES (${id}, ${`properties/${id}/${uuid()}`}, 800, 600, 'x', ${i})`;
    }
    const r = await upload(id, real12[1]!);
    expect([r.status, r.body.error]).toEqual([409, 'photo_limit']);
    expect(await images(id)).toHaveLength(40);
    expect(filesOf(id)).toEqual([]);
  });
});

describe('objava, javni prikaz i upravljanje (stvarne Server Actions)', () => {
  it('objava je zaključana bez fotografije, otključana poslije uploada; prvi javni zahtjev vraća novu verziju', async () => {
    const id = await newDraft('P6http Objava');
    const slug = (await row(id))!.slug as string;
    const blocked = await act(ACTIONS_FILE, 'publishPropertyAction', [id]);
    expect(blocked.value).toMatchObject({ ok: false, message: expect.stringMatching(/fotografij/i) });

    const a = await upload(id, real12[0]!);
    expect(a.status).toBe(201);
    const pub = await act(ACTIONS_FILE, 'publishPropertyAction', [id]);
    expect(pub.value).toMatchObject({ ok: true });
    const keyA = ((await images(id))[0]!.storage_key as string).split('/')[2]!;
    let html = await (await fetch(`${BASE}/nekretnine/${slug}`)).text();
    expect(html).toContain(keyA);

    // Nova fotografija: prvi javni zahtjev odmah poslije uploada već sadrži obje (revalidateTag expire:0).
    expect((await upload(id, real12[1]!)).status).toBe(201);
    const keyB = ((await images(id))[1]!.storage_key as string).split('/')[2]!;
    html = await (await fetch(`${BASE}/nekretnine/${slug}`)).text();
    expect(html).toContain(keyB);
    expect(html.indexOf(keyA)).toBeLessThan(html.indexOf(keyB));

    // Naslovna: B postaje prva; prvi javni zahtjev pokazuje novi redosljed.
    const [ia, ib] = await images(id);
    const cover = await act(PHOTO_ACTIONS, 'setCoverAction', [id, ib!.id]);
    expect(cover.value).toMatchObject({ ok: true });
    html = await (await fetch(`${BASE}/nekretnine/${slug}`)).text();
    expect(html.indexOf(keyB)).toBeLessThan(html.indexOf(keyA));

    // Redosljed nazad
    expect((await act(PHOTO_ACTIONS, 'reorderPhotosAction', [id, [ia!.id as string, ib!.id as string]])).value).toMatchObject({ ok: true });
    expect((await images(id)).map((r) => r.id)).toEqual([ia!.id, ib!.id]);
    // zastarjeli spisak
    expect((await act(PHOTO_ACTIONS, 'reorderPhotosAction', [id, [ia!.id as string]])).value).toMatchObject({ ok: false });

    // Brisanje B: nestaje iz javnog prikaza i sa diska (tek poslije commita)
    expect((await act(PHOTO_ACTIONS, 'deletePhotoAction', [id, ib!.id])).value).toMatchObject({ ok: true });
    html = await (await fetch(`${BASE}/nekretnine/${slug}`)).text();
    expect(html).not.toContain(keyB);
    expect(filesOf(id).some((f) => f.startsWith(keyB))).toBe(false);

    // Posljednja fotografija objavljenog oglasa: zabranjeno, ništa se ne mijenja
    const last = await act(PHOTO_ACTIONS, 'deletePhotoAction', [id, ia!.id]);
    expect(last.value).toMatchObject({ ok: false, message: expect.stringMatching(/najmanje jednu fotografiju/) });
    expect(await images(id)).toHaveLength(1);
    expect(filesOf(id).some((f) => f.startsWith(keyA))).toBe(true);
    expect((await fetch(`${BASE}/nekretnine/${slug}`)).status).toBe(200);

    // Audit za sve uspješne mutacije fotografija; neuspjele (odbijeno brisanje) nisu upisane
    const log = await actions(id);
    expect(log.filter((a) => a === 'property.photo_added')).toHaveLength(2);
    for (const a of ['property.cover_changed', 'property.photos_reordered', 'property.photo_deleted']) expect(log).toContain(a);
    expect(log.filter((a) => a === 'property.photo_deleted')).toHaveLength(1);
  }, 120_000);

  it('Server Actions fotografija odbijaju goste, tuđi Origin i neispravne ID-jeve (bez 5xx)', async () => {
    const id = await newDraft('P6http Actions');
    await upload(id, real12[2]!);
    const [img] = await images(id);
    const calls: Array<[string, unknown[]]> = [['setCoverAction', [id, img!.id]], ['deletePhotoAction', [id, img!.id]], ['reorderPhotosAction', [id, [img!.id]]]];
    for (const [name, args] of calls) {
      const guest = await act(PHOTO_ACTIONS, name, args, { cookie: null });
      expect(guest.value?.ok ?? false, name).toBe(false);
      const evil = await act(PHOTO_ACTIONS, name, args, { origin: 'http://evil.example' });
      expect(evil.value?.ok ?? false, name).toBe(false);
    }
    expect(await images(id)).toHaveLength(1);
    for (const args of [['x y', uuid()], [id, 'nije-uuid'], [id, "'; DROP TABLE property;--"]]) {
      const r = await act(PHOTO_ACTIONS, 'deletePhotoAction', args);
      expect(r.status).toBeLessThan(500);
      expect(r.value).toMatchObject({ ok: false });
    }
    expect(await images(id)).toHaveLength(1);
  }, 60_000);
});

describe('konkurentno prekoračenje limita veličine i broja piksela', () => {
  it('6 paralelnih zahtjeva preko 15 MB: svi 413, ništa upisano; 4 paralelne slike preko 50 MP: 400 too_many_pixels', async () => {
    const id = await newDraft('P6http LimitiVelicine');
    const tooBig = Buffer.alloc(15 * 1024 * 1024 + 1, 7);
    const sizes = await withPeakRss(() => Promise.all(Array.from({ length: 6 }, () => upload(id, tooBig))));
    expect(sizes.result.map((r) => r.status)).toEqual(Array(6).fill(413));
    const wide = await sharp({ create: { width: 8000, height: 6500, channels: 3, background: '#789' } }).png({ compressionLevel: 9 }).toBuffer(); // 52 MP, mali fajl
    expect(wide.length).toBeLessThan(15 * 1024 * 1024);
    const px = await withPeakRss(() => Promise.all(Array.from({ length: 4 }, () => upload(id, wide))));
    // Po korisniku su najviše 2 istovremena upload-a (upload-gate): ostali su 503 busy; ponovljeni redom daju 400.
    const outcomes = px.result.map((r) => [r.status, r.body.error]);
    for (const o of outcomes) expect([[400, 'too_many_pixels'], [503, 'busy']]).toContainEqual(o);
    expect(outcomes.filter((o) => o[0] === 400).length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < outcomes.filter((o) => o[0] === 503).length; i++) {
      const again = await upload(id, wide);
      expect([again.status, again.body.error]).toEqual([400, 'too_many_pixels']);
    }
    expect(await images(id)).toHaveLength(0);
    expect(filesOf(id)).toEqual([]);
    mkdirSync(path.dirname(MEM_OUT), { recursive: true });
    const prev = existsSync(MEM_OUT) ? readFileSync(MEM_OUT, 'utf8') : '';
    writeFileSync(MEM_OUT, prev + `6 paralelnih zahtjeva >15 MB: svi 413 (RSS prije ${sizes.before.toFixed(0)} MB, vrh ${sizes.peak.toFixed(0)} MB). 4 paralelne slike 52 MP: svi 400 too_many_pixels (RSS vrh ${px.peak.toFixed(0)} MB).\n`);
  }, 120_000);
});

describe('red obrade i memorija (stvarne fotografije 12 MP)', () => {
  it('5 paralelnih uploada: nijedan 5xx osim 503; peak RSS se bilježi', async () => {
    const id = await newDraft('P6http Paralelno5');
    const m = await withPeakRss(() => Promise.all(real12.map((b) => upload(id, b))));
    const statuses = m.result.map((r) => r.status);
    const lines = [`5 paralelnih uploada, pravi JPEG 12 MP (4000×3000), veličine MB: ${real12.map((b) => (b.length / 1048576).toFixed(1)).join(', ')}`, `statusi: ${statuses.join(', ')}`, `RSS servera (proces + djeca): prije ${m.before.toFixed(0)} MB, vrh ${m.peak.toFixed(0)} MB, trajanje ${m.ms} ms`];
    mkdirSync(path.dirname(MEM_OUT), { recursive: true });
    writeFileSync(MEM_OUT, (existsSync(MEM_OUT) ? readFileSync(MEM_OUT, 'utf8') : '') + lines.join('\n') + '\n');
    for (const s of statuses) expect([201, 503], `statusi: ${statuses}`).toContain(s);
    for (const r of m.result.filter((x) => x.status === 503)) expect(r.retryAfter).toBeTruthy();
    expect((await images(id)).length).toBe(statuses.filter((s) => s === 201).length);
    expect(m.peak).toBeLessThan(1500);
  }, 180_000);

  it('preljev reda: 10 paralelnih uploada daje 201 ili 503 + Retry-After; ponovni pokušaj odbijenih sa istim uploadId uspijeva bez duplikata', async () => {
    const id = await newDraft('P6http Paralelno10');
    const jobs = Array.from({ length: 10 }, (_, i) => ({ uploadId: uuid(), data: real12[i % real12.length]! }));
    const m = await withPeakRss(() => Promise.all(jobs.map((j) => upload(id, j.data, { uploadId: j.uploadId }))));
    const statuses = m.result.map((r) => r.status);
    for (const s of statuses) expect([201, 503], `statusi: ${statuses}`).toContain(s);
    for (const r of m.result.filter((x) => x.status === 503)) expect(r.retryAfter).toBe('3');
    const rejected = jobs.filter((_, i) => m.result[i]!.status === 503);
    for (const j of rejected) expect((await upload(id, j.data, { uploadId: j.uploadId })).status).toBeLessThan(300);
    expect(await images(id)).toHaveLength(10);
    const prev = existsSync(MEM_OUT) ? readFileSync(MEM_OUT, 'utf8') : '';
    writeFileSync(MEM_OUT, prev + `10 paralelnih uploada: statusi ${statuses.join(', ')} (503: ${rejected.length}); RSS prije ${m.before.toFixed(0)} MB, vrh ${m.peak.toFixed(0)} MB, trajanje ${m.ms} ms\nOdbijeni su ponovljeni sa istim uploadId: ukupno 10 fotografija, bez duplikata.\n`);
  }, 240_000);
});
