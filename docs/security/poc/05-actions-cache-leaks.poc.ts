// PoC 2c/2g/2h + dodatni kriterijumi: Server Actions (Origin šema/host/port, eskalacija admin→owner, mass-assignment, tuđi ID-jevi, zadnji owner),
// keš (admin sesija ↔ javni keš, draft izolacija), curenje osjetljivih podataka (HTML, RSC, greške, logovi), DB privilegije ac_app, rast tabela bez cleanup-a.
import { writeFileSync } from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import postgres from 'postgres';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { callAction, ACTIONS_FILE, form, validFields, type ActionResponse } from '../../../tests/helpers/server-action';
import { DIST, startServer, TEST_SECRET, type TestServer } from '../../../tests/helpers/next-server';
import { cleanTestData, connect, DOMAIN, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../../../tests/helpers/auth-env';
import { testUrls } from '../../../tests/db/guard';

const env = connect();
const URLS = testUrls();
process.env.DATABASE_URL = URLS.app;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
const PORT = 3405;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.BETTER_AUTH_URL = BASE;
const h = makeAuth(env, {}, BASE);
const out: Record<string, unknown> = {};
const TEAM = 'src/app/admin/tim/actions.ts';
const PHOTO = 'src/app/admin/nekretnine/photo-actions.ts';
let server: TestServer;
let uploads: string;
const ck: Record<string, string> = {};

async function login(name: string) {
  const r = await fetch(`${BASE}/api/auth/sign-in/email`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ email: emailOf(name), password: STRONG }) });
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}
interface St { ok?: boolean; message?: string; errors?: Record<string, string> }
const act = (who: string | null, file: string, name: string, args: unknown[], origin?: string | null, extraHeaders?: Record<string, string>) =>
  callAction<St>(file, name, args, { base: BASE, dist: DIST, cookie: who ? ck[who] : undefined, origin, extraHeaders }) as Promise<ActionResponse<St>>;
const uid = async (name: string) => (await env.owner`SELECT id FROM "user" WHERE email = ${emailOf(name)}`)[0]!.id as string;
const mk = async (who: string, title: string, extra: Record<string, string | string[] | boolean | number | undefined> = {}) => {
  const r = await act(who, ACTIONS_FILE, 'createPropertyAction', [null, form(validFields({ title, ...extra }))]);
  return /\/admin\/nekretnine\/([^/?;]+)/.exec(r.redirect ?? '')?.[1] ?? '';
};
const upload = async (who: string, pid: string) => {
  const jpeg = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#789' } }).jpeg().toBuffer();
  const r = await fetch(`${BASE}/api/admin/photos?propertyId=${pid}&uploadId=${crypto.randomUUID()}`, { method: 'POST', headers: { cookie: ck[who]!, origin: BASE, 'x-forwarded-for': freshIp() }, body: new Uint8Array(jpeg) });
  return ((await r.json()) as { id: string }).id;
};
const get = (p: string, who?: string, headers: Record<string, string> = {}) => fetch(BASE + p, { redirect: 'manual', headers: { 'x-forwarded-for': freshIp(), ...(who ? { cookie: ck[who]! } : {}), ...headers } });

beforeAll(async () => {
  await env.owner`DELETE FROM property WHERE slug LIKE 'p9act%'`;
  await cleanTestData(env);
  for (const [n, r] of [['a-owner', 'owner'], ['a-owner2', 'owner'], ['a-admin', 'admin'], ['a-admin2', 'admin']] as const) await makeUser(h.auth, n, r);
  uploads = mkdtempSync(path.join(tmpdir(), 'ac-act-'));
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1', UPLOADS_DIR: uploads });
  for (const n of ['a-owner', 'a-owner2', 'a-admin', 'a-admin2']) ck[n] = await login(n);
}, 300_000);
afterAll(async () => {
  out.serverLogHasEmailOrPath = { domain: server.log().includes(DOMAIN), usersPath: server.log().includes('/Users/'), stack: /\n\s+at /.test(server.log()) };
  writeFileSync('docs/security/raw/05-server-log.txt', server.log().slice(-6000));
  writeFileSync('docs/security/raw/05-actions-cache-leaks.json', JSON.stringify(out, null, 1));
  await server?.stop();
  await env.owner`DELETE FROM audit_log WHERE entity = 'property' AND entity_id IN (SELECT id FROM property WHERE slug LIKE 'p9act%')`;
  await env.owner`DELETE FROM property WHERE slug LIKE 'p9act%'`;
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
  rmSync(uploads, { recursive: true, force: true });
});

describe('2g: Origin za Server Actions', () => {
  it('šema/host/port/null/izostavljen/poddomen/x-forwarded-host: samo tačan origin prolazi (nijedan neispravan ne upisuje red)', async () => {
    const variants: Record<string, string | null> = {
      correct: BASE, schemeHttps: BASE.replace('http:', 'https:'), otherPort: `http://127.0.0.1:${PORT + 1}`, otherHost: 'http://localhost:' + PORT,
      evil: 'http://evil.example', nullOrigin: 'null', missing: null, trailingSlash: BASE + '/', userinfo: `http://evil.example@127.0.0.1:${PORT}`, uppercaseHost: BASE.toUpperCase(),
    };
    const res: Record<string, string> = {};
    for (const [k, o] of Object.entries(variants)) {
      const before = (await env.owner`SELECT count(*)::int AS n FROM property WHERE title LIKE 'p9act origin%'`)[0]!.n as number;
      const r = await act('a-admin', ACTIONS_FILE, 'createPropertyAction', [null, form(validFields({ title: `p9act origin ${k}` }))], o);
      const after = (await env.owner`SELECT count(*)::int AS n FROM property WHERE title LIKE 'p9act origin%'`)[0]!.n as number;
      res[k] = `${r.status} created=${after - before}`;
    }
    // x-forwarded-host zaglavlje sa tuđim hostom i usklađenim tuđim Origin-om
    const before = (await env.owner`SELECT count(*)::int AS n FROM property WHERE title LIKE 'p9act xfh%'`)[0]!.n as number;
    const x = await act('a-admin', ACTIONS_FILE, 'createPropertyAction', [null, form(validFields({ title: 'p9act xfh' }))], 'http://evil.example', { 'x-forwarded-host': 'evil.example' });
    res.xForwardedHostEvil = `${x.status} created=${((await env.owner`SELECT count(*)::int AS n FROM property WHERE title LIKE 'p9act xfh%'`)[0]!.n as number) - before}`;
    out.actionOrigin = res;
    for (const [k, v] of Object.entries(res)) if (k !== 'correct' && k !== 'trailingSlash') expect(v, k).toMatch(/created=0$/);
    expect(res.correct).toMatch(/created=1$/);
  });
});

describe('2c: eskalacija i sesije', () => {
  it('admin poziva SVE owner akcije (pozivnica uloge owner, promjena vlastite i tuđe uloge, deaktivacija owner-a): nijedna ne mijenja bazu', async () => {
    const o1 = await uid('a-owner');
    const me = await uid('a-admin');
    const snap = async () => JSON.stringify([await env.owner`SELECT id, role, banned FROM "user" ORDER BY id`, (await env.owner`SELECT count(*)::int AS n FROM admin_invitation`)[0]]);
    const before = await snap();
    const r: Record<string, string> = {};
    const fd = (o: Record<string, string>) => form(o);
    const calls: [string, string, unknown[]][] = [
      [TEAM, 'inviteAction', [null, fd({ email: emailOf('a-newowner'), role: 'owner' })]],
      [TEAM, 'changeRoleAction', [null, fd({ id: me, role: 'owner' })]],
      [TEAM, 'changeRoleAction', [null, fd({ id: o1, role: 'admin' })]],
      [TEAM, 'deactivateMemberAction', [null, fd({ id: o1 })]],
      [TEAM, 'activateMemberAction', [null, fd({ id: o1 })]],
    ];
    for (const [f, n, a] of calls) { const x = await act('a-admin', f, n, a); r[n] = `${x.status} ${x.redirect ?? ''} ${JSON.stringify(x.value)?.slice(0, 60)}`; }
    out.adminCallingOwnerActions = r;
    expect(await snap()).toBe(before);
    // stranice owner-a
    out.adminOwnerPages = { tim: (await get('/admin/tim', 'a-admin')).status, audit: (await get('/admin/audit', 'a-admin')).status };
    expect(out.adminOwnerPages).toEqual({ tim: 404, audit: 404 });
  });

  it('mass-assignment: dodatna polja pri kreiranju (publication, isDemo, featured, id, slug_locked, publishedAt) se ignorišu ili odbijaju', async () => {
    const r = await act('a-admin', ACTIONS_FILE, 'createPropertyAction', [null, form(validFields({ title: 'p9act mass', publication: 'published', isDemo: 'true', is_demo: 'true', featured: 'on', id: 'demo-hack', slug_locked: 'true', publishedAt: '2020-01-01', agentSlug: 'nepostojeci' }))]);
    const row = (await env.owner`SELECT id, publication, is_demo, featured, slug_locked, published_at, agent_slug FROM property WHERE title = 'p9act mass'`)[0];
    out.massAssignment = { status: r.status, value: r.value, row };
    if (row) { expect(row.publication).toBe('draft'); expect(row.is_demo).toBe(false); expect(row.featured).toBe(false); expect(row.id).not.toBe('demo-hack'); }
  });

  it('deaktiviran sa starom sesijom (bez brisanja sesije): Server Action i upload su bez efekta', async () => {
    const id = await uid('a-admin2');
    await env.owner`UPDATE "user" SET banned = true WHERE id = ${id}`;
    const r = await act('a-admin2', ACTIONS_FILE, 'createPropertyAction', [null, form(validFields({ title: 'p9act banned' }))]);
    const n = (await env.owner`SELECT count(*)::int AS n FROM property WHERE title = 'p9act banned'`)[0]!.n as number;
    out.bannedStaleSessionAction = { status: r.status, redirect: r.redirect, created: n };
    await env.owner`UPDATE "user" SET banned = false WHERE id = ${id}`;
    expect(n).toBe(0);
  });

  it('zadnji owner: 2 owner-a se istovremeno deaktiviraju (6 rundi), uvijek ostaje bar jedan aktivan', async () => {
    const [o1, o2] = [await uid('a-owner'), await uid('a-owner2')];
    const results: number[] = [];
    for (let i = 0; i < 6; i++) {
      await Promise.all([
        act('a-owner', TEAM, 'deactivateMemberAction', [null, form({ id: o2 })]),
        act('a-owner2', TEAM, 'deactivateMemberAction', [null, form({ id: o1 })]),
      ]);
      const active = (await env.owner`SELECT count(*)::int AS n FROM "user" WHERE role = 'owner' AND banned = false`)[0]!.n as number;
      results.push(active);
      await env.owner`UPDATE "user" SET banned = false WHERE id IN (${o1}, ${o2})`;
      ck['a-owner'] = await login('a-owner');
      ck['a-owner2'] = await login('a-owner2');
    }
    out.lastOwnerRace = results;
    expect(results.every((n) => n >= 1)).toBe(true);
  });

  it('tuđi ID-jevi fotografija: setCover/deletePhoto/reorder sa imageId drugog oglasa su odbijeni i ne mijenjaju drugi oglas', async () => {
    const X = await mk('a-admin', 'p9act X');
    const Y = await mk('a-admin', 'p9act Y');
    const ix = await upload('a-admin', X);
    const iy1 = await upload('a-admin', Y);
    const iy2 = await upload('a-admin', Y);
    const imgs = async (p: string) => JSON.stringify(await env.owner`SELECT id, position FROM property_image WHERE property_id = ${p} ORDER BY position`);
    const beforeY = await imgs(Y);
    const r1 = await act('a-admin', PHOTO, 'setCoverAction', [X, iy2]);
    const r2 = await act('a-admin', PHOTO, 'deletePhotoAction', [X, iy1]);
    const r3 = await act('a-admin', PHOTO, 'reorderPhotosAction', [X, [ix, iy1]]);
    out.foreignImageIds = [r1.value, r2.value, r3.value];
    expect(await imgs(Y)).toBe(beforeY);
    for (const r of [r1, r2, r3]) expect(r.value).toMatchObject({ ok: false });
  });
});

describe('2h: keš i izolacija', () => {
  it('javne stranice: odgovor sa admin kolačićem je bajt-identičan anonimnom, bez Set-Cookie; draft je 404 i sa admin kolačićem; /admin je no-store', async () => {
    const draft = await mk('a-admin', 'p9act draft');
    const dslug = (await env.owner`SELECT slug FROM property WHERE id = ${draft}`)[0]!.slug as string;
    const rows: Record<string, unknown> = {};
    for (const p of ['/', '/prodaja', '/izdavanje', '/kontakt', '/o-nama', '/sacuvano', '/api/nekretnine', '/sitemap.xml']) {
      const anon = await get(p);
      const adm = await get(p, 'a-owner');
      const [a, b] = [await anon.text(), await adm.text()];
      // Streaming RSC chunkovi stižu različitim redom i između dva anonimna zahtjeva (vidi 05b), pa se poredi sadržaj bez redosljeda i odsustvo podataka sesije.
      const sorted = (x: string) => [...x.matchAll(/<script>self\.__next_f\.push\(.*?\)<\/script>/gs)].map((m) => m[0]).sort().join('');
      const ownerId = await uid('a-owner');
      const leaks = [ownerId, emailOf('a-owner'), 'a-owner'].filter((n) => b.includes(n));
      rows[p] = { identicalBytes: a === b, sameLength: a.length === b.length, sameFlightChunksUnordered: sorted(a) === sorted(b), ownerDataInResponse: leaks, setCookie: adm.headers.get('set-cookie') ?? anon.headers.get('set-cookie'), cc: adm.headers.get('cache-control'), vary: adm.headers.get('vary') };
      expect(leaks, p).toEqual([]);
      expect(adm.headers.get('set-cookie'), p).toBeNull();
    }
    out.publicWithAndWithoutSession = rows;
    const d1 = (await get(`/nekretnine/${dslug}`, 'a-owner')).status;
    const d2 = (await get(`/nekretnine/${dslug}`)).status;
    const apiHas = (await (await get('/api/nekretnine')).text()).includes(dslug);
    const sm = (await (await get('/sitemap.xml')).text()).includes(dslug);
    out.draftVisibility = { detailWithOwnerSession: d1, detailAnon: d2, inPublicApi: apiHas, inSitemap: sm };
    expect([d1, d2, apiHas, sm]).toEqual([404, 404, false, false]);
    const byId = await (await get(`/api/nekretnine?ids=${draft}`)).json();
    out.draftByIdInPublicApi = byId;
    expect(byId.items).toEqual([]);
    const adminPage = await get('/admin', 'a-owner');
    const preview = await get(`/admin/nekretnine/${draft}/pregled`);
    out.adminHeaders = { admin: adminPage.headers.get('cache-control'), previewAnon: preview.status, previewAnonLocation: preview.headers.get('location') };
    expect(adminPage.headers.get('cache-control') ?? '').toMatch(/no-store|private/);
    expect(preview.status).toBe(307);
    // dugotrajan javni keš: poslije admin zahtjeva, anonimni zahtjev za detalj draft-a i dalje 404
    expect((await get(`/nekretnine/${dslug}`)).status).toBe(404);
  });
});

describe('curenje podataka: HTML, RSC, greške, logovi', () => {
  it('javne stranice (HTML i RSC) ne sadrže emailove, hasheve, tokene, putanje fajlova ni interna imena env varijabli', async () => {
    const needles = [DOMAIN, 'password', 'token_hash', 'tokenHash', 'DATABASE_URL', 'BETTER_AUTH', 'ac_app', '/Users/', 'ac.session_token', 'smtp'];
    const found: Record<string, string[]> = {};
    for (const p of ['/', '/prodaja', '/kontakt', '/o-nama', '/sacuvano', '/prijava', '/zaboravljena-lozinka', '/pozivnica', '/reset-lozinke']) {
      for (const hdr of [{}, { RSC: '1' }]) {
        const t = await (await get(p, undefined, hdr)).text();
        const hit = needles.filter((n) => t.toLowerCase().includes(n.toLowerCase()) && !(n === 'password' && /type="password"|autoComplete|lozinka/i.test(t) && !/passwordHash|"password":/i.test(t)));
        if (hit.length) (found[`${p}${'RSC' in hdr ? ' (RSC)' : ''}`] ??= []).push(...hit);
      }
    }
    out.publicPayloadNeedles = found;
  });

  it('admin (ne-owner) stranice ne sadrže tuđe emailove/hasheve; owner stranica /admin/tim sadrži emailove samo za owner-a; RSC isto', async () => {
    const hits: Record<string, string[]> = {};
    for (const p of ['/admin', '/admin/nalog', '/admin/nekretnine/nova']) {
      for (const hdr of [{}, { RSC: '1' }]) {
        const t = await (await get(p, 'a-admin', hdr)).text();
        const f = [emailOf('a-owner'), emailOf('a-owner2'), emailOf('a-admin2'), 'password_hash', 'token_hash', 'accessToken'].filter((n) => t.includes(n));
        if (f.length) hits[`${p}${'RSC' in hdr ? ' (RSC)' : ''}`] = f;
      }
    }
    out.adminNonOwnerForeignDataInPayload = hits;
  });

  it('greške: nevaljan Server Action zahtjev, ogromno tijelo, nepostojeća ruta i /api/auth/error ne vraćaju stack, putanje ni vrijednosti okruženja; reflektovani parametri su escapovani', async () => {
    const bodies: Record<string, string> = {};
    const bad = await fetch(`${BASE}/admin/nekretnine/nova`, { method: 'POST', headers: { cookie: ck['a-admin']!, origin: BASE, 'next-action': 'deadbeef', 'content-type': 'text/plain' }, body: '[]' });
    bodies.badActionId = `${bad.status} ${(await bad.text()).slice(0, 200)}`;
    const real = await act('a-admin', ACTIONS_FILE, 'createPropertyAction', ['not-a-formdata', 5, { x: 1 }]);
    bodies.wrongArgs = `${real.status} ${real.text.slice(0, 200)}`;
    const nf = await get('/nema-ove-stranice-<img src=x onerror=alert(1)>');
    bodies.notFoundReflect = `${nf.status} reflected=${(await nf.text()).includes('<img src=x onerror=alert(1)>')}`;
    const er = await get('/api/auth/error?error=<img src=x onerror=alert(1)>');
    bodies.authError = `${er.status} reflected=${(await er.text()).includes('<img src=x onerror=alert(1)>')}`;
    const cb = await fetch(`${BASE}/api/auth/sign-in/email`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ email: emailOf('a-admin'), password: STRONG, callbackURL: 'https://evil.example/' }) });
    bodies.openRedirectCallbackURL = `${cb.status} ${(await cb.text()).slice(0, 150)}`;
    out.errorBodies = bodies;
    for (const v of Object.values(bodies)) { expect(v).not.toMatch(/\/Users\/|node_modules|at \w+ \(|DATABASE_URL|BETTER_AUTH_SECRET/); }
    expect(bodies.authError).toMatch(/reflected=false/);
  });
});

describe('DB privilegije ac_app (efektivne) i cleanup', () => {
  it('ac_app: DDL, audit UPDATE/DELETE, superuser mogućnosti, PUBLIC grantovi', async () => {
    const app = postgres(URLS.app, { max: 1, connect_timeout: 5, onnotice: () => {} });
    const code = async (q: string) => { try { await app.unsafe(q); return 'OK'; } catch (e) { return (e as { code?: string }).code ?? 'ERR'; } };
    const r: Record<string, string> = {};
    for (const q of [
      'CREATE TABLE zz (id int)', 'ALTER TABLE property ADD COLUMN zz int', 'DROP TABLE property', 'TRUNCATE property', 'CREATE INDEX zz ON property (title)', 'CREATE SCHEMA zz', 'CREATE TEMP TABLE zz (id int)',
      'CREATE EXTENSION IF NOT EXISTS pgcrypto', 'ALTER SYSTEM SET work_mem = 1000', "SET session_replication_role = 'replica'", 'SET ROLE ac_owner', 'SET ROLE ac_admin',
      "COPY (SELECT 1) TO PROGRAM 'id'", "SELECT pg_read_file('/etc/passwd')", "SELECT lo_import('/etc/passwd')", 'ALTER TABLE audit_log DISABLE TRIGGER ALL', 'DROP TRIGGER IF EXISTS x ON audit_log',
      "UPDATE audit_log SET action = 'x' WHERE false", "DELETE FROM audit_log WHERE false", 'TRUNCATE audit_log', 'GRANT ALL ON audit_log TO PUBLIC', 'CREATE POLICY p ON property USING (true)', 'ALTER TABLE audit_log DISABLE ROW LEVEL SECURITY',
      'SELECT * FROM drizzle.__drizzle_migrations LIMIT 1', 'DELETE FROM drizzle.__drizzle_migrations',
    ]) r[q] = await code(q);
    out.acAppAttempts = r;
    const pub = await app.unsafe(`SELECT 'table' AS k, c.relname AS n FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace='public'::regnamespace AND a.grantee=0
      UNION ALL SELECT 'func', p.proname FROM pg_proc p, aclexplode(p.proacl) a WHERE p.pronamespace='public'::regnamespace AND a.grantee=0
      UNION ALL SELECT 'schema', n.nspname FROM pg_namespace n, aclexplode(n.nspacl) a WHERE a.grantee=0 AND n.nspname NOT LIKE 'pg\\_%' AND n.nspname <> 'information_schema'`);
    out.publicGrants = pub;
    const priv = await app.unsafe(`SELECT table_name, string_agg(privilege_type, ',' ORDER BY privilege_type) p FROM information_schema.role_table_grants WHERE grantee = 'ac_app' AND table_schema = 'public' GROUP BY 1 ORDER BY 1`);
    out.acAppTableGrants = priv.map((x) => `${x.table_name}: ${x.p}`);
    const meta = await app.unsafe(`SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, (SELECT count(*) FROM pg_auth_members m WHERE m.member = r.oid) AS memberships FROM pg_roles r WHERE rolname = 'ac_app'`);
    out.acAppRole = meta[0];
    await app.end();
    for (const q of ['CREATE TABLE zz (id int)', 'ALTER TABLE property ADD COLUMN zz int', 'DROP TABLE property', 'TRUNCATE property', 'CREATE SCHEMA zz', "UPDATE audit_log SET action = 'x' WHERE false", 'DELETE FROM audit_log WHERE false', 'TRUNCATE audit_log', 'SET ROLE ac_owner', "COPY (SELECT 1) TO PROGRAM 'id'", "SELECT pg_read_file('/etc/passwd')", 'ALTER TABLE audit_log DISABLE TRIGGER ALL', 'DELETE FROM drizzle.__drizzle_migrations']) expect(r[q], q).not.toBe('OK');
    expect(pub).toHaveLength(0);
  });

  it('plan §9 cleanup: istekle sesije, rate_limit, verification, pozivnice se ne čiste (nema cleanup.ts); mjeri se rast rate_limit pri nasumičnim emailovima', async () => {
    const n0 = (await env.owner`SELECT count(*)::int AS n FROM rate_limit`)[0]!.n as number;
    for (let i = 0; i < 40; i++) {
      await fetch(`${BASE}/api/password/request`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ email: `nasumican${i}-${Date.now()}@primjer.invalid` }) }).then((r) => r.arrayBuffer());
    }
    const n1 = (await env.owner`SELECT count(*)::int AS n FROM rate_limit`)[0]!.n as number;
    await env.owner`INSERT INTO session (id, user_id, token, expires_at, created_at, updated_at) SELECT 'old-sess', id, 'old-token-poc', now() - interval '30 days', now() - interval '31 days', now() - interval '31 days' FROM "user" LIMIT 1`;
    await new Promise((r) => setTimeout(r, 2000));
    const oldStillThere = (await env.owner`SELECT count(*)::int AS n FROM session WHERE id = 'old-sess'`)[0]!.n as number;
    await env.owner`DELETE FROM session WHERE id = 'old-sess'`;
    out.noCleanup = { rateLimitRowsBefore: n0, after40RandomEmails: n1, expiredSessionStillPresentAfterWait: oldStillThere };
  });
});
