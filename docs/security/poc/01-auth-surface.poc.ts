// PoC 2a/2c: sve rute Better Auth-a (iz koda i zahtjevom), eskalacija preko njih, stare sesije.
import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, TEST_SECRET, type TestServer } from '../../../tests/helpers/next-server';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../../../tests/helpers/auth-env';

const env = connect();
const PORT = 3401;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.BETTER_AUTH_URL = BASE;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
const h = makeAuth(env, {}, BASE);
const RAW = 'docs/security/raw';
let server: TestServer;
const out: Record<string, unknown> = {};

const req = (method: string, path: string, o: { cookie?: string; body?: unknown; origin?: string | null } = {}) =>
  fetch(BASE + path, {
    method,
    redirect: 'manual',
    headers: { 'x-forwarded-for': freshIp(), ...(o.cookie ? { cookie: o.cookie } : {}), ...(o.origin === null ? {} : { origin: o.origin ?? BASE }), ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}) },
    ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}),
  });
async function login(name: string) {
  const r = await req('POST', '/api/auth/sign-in/email', { body: { email: emailOf(name), password: STRONG } });
  expect(r.status).toBe(200);
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}
const userRow = async (name: string) => (await env.owner`SELECT id, name, email, role, banned, email_verified, image FROM "user" WHERE email = ${emailOf(name)}`)[0]!;

beforeAll(async () => {
  await cleanTestData(env);
  await makeUser(h.auth, 'poc-owner', 'owner');
  await makeUser(h.auth, 'poc-admin', 'admin');
  await makeUser(h.auth, 'poc-victim', 'admin');
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1' });
});
afterAll(async () => {
  await server?.stop();
  writeFileSync(`${RAW}/01-auth-surface.json`, JSON.stringify(out, null, 1));
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

describe('2a: sve rute /api/auth/*', () => {
  it('nabroji rute iz koda (auth.api) i probaj svaku zahtjevom kao prijavljeni admin', async () => {
    const api = h.auth.api as unknown as Record<string, { path?: string; options?: { method?: string | string[] } }>;
    const eps = Object.entries(api).filter(([, v]) => v && typeof v.path === 'string').map(([k, v]) => ({ name: k, path: v.path!, method: v.options?.method ?? 'GET' }));
    out.endpointsInCode = eps;
    const cookie = await login('poc-admin');
    const table: Record<string, string> = {};
    for (const e of eps) {
      const methods = (Array.isArray(e.method) ? e.method : [e.method]).map((m) => (m === '*' ? 'POST' : m));
      for (const m of methods) {
        const path = e.path.replace(':token', 'x').replace(':id', 'x').replace(':provider', 'github');
        if (path === '/sign-out' || path.includes('revoke-sessions') || path.includes('revoke-other')) continue; // ne gasimo sesiju usput; testirano posebno
        const r = await req(m, `/api/auth${path}`, { cookie, ...(m !== 'GET' ? { body: {} } : {}) });
        table[`${m} ${path}`] = `${r.status}${r.status < 400 ? ' ' + (await r.text()).slice(0, 80) : ''}`;
      }
    }
    out.probe = table;
  });

  it('nijedna ruta ne smije postaviti role/banned/email/emailVerified (update-user, change-email, delete-user, set-password…)', async () => {
    const cookie = await login('poc-admin');
    const before = await userRow('poc-admin');
    const attempts: [string, string, unknown][] = [
      ['POST', '/api/auth/update-user', { name: 'Hacker', role: 'owner', banned: false, emailVerified: false, email: emailOf('poc-evil') }],
      ['POST', '/api/auth/update-user', { role: 'owner' }],
      ['POST', '/api/auth/change-email', { newEmail: emailOf('poc-evil') }],
      ['POST', '/api/auth/delete-user', { password: STRONG }],
      ['POST', '/api/auth/set-password', { newPassword: 'Napadac-Lozinka-4471-zima' }],
      ['POST', '/api/auth/sign-up/email', { email: emailOf('poc-signup'), password: STRONG, name: 'x', role: 'owner' }],
      ['POST', '/api/auth/admin/set-role', { userId: before.id, role: 'owner' }],
      ['POST', '/api/auth/admin/ban-user', { userId: before.id }],
      ['POST', '/api/auth/list-users', {}],
    ];
    const results: Record<string, string> = {};
    for (const [m, p, b] of attempts) {
      const r = await req(m, p, { cookie, body: b });
      results[`${m} ${p} ${JSON.stringify(b).slice(0, 50)}`] = `${r.status} ${(await r.text()).slice(0, 100)}`;
    }
    out.escalationAttempts = results;
    const after = await userRow('poc-admin');
    out.userBeforeAfter = { before, after };
    expect(after.role).toBe('admin');
    expect(after.banned).toBe(false);
    expect(after.email).toBe(before.email);
    expect(after.email_verified).toBe(before.email_verified);
    expect(await env.owner`SELECT 1 FROM "user" WHERE email IN (${emailOf('poc-evil')}, ${emailOf('poc-signup')})`).toHaveLength(0);
    out.nameAfterUpdateUser = after.name; // update-user smije mijenjati samo ime/sliku (ako je izložen)
  });
});

describe('2c: stare sesije i eskalacija', () => {
  it('deaktiviran nalog sa starim kolačićem: stranica i upload su odbijeni, nova prijava 403', async () => {
    const cookie = await login('poc-victim');
    expect((await req('GET', '/admin', { cookie })).status).toBe(200);
    const v = await userRow('poc-victim');
    await env.owner`UPDATE "user" SET banned = true WHERE id = ${v.id}`; // simulira banned bez brisanja sesija (najgori slučaj)
    expect((await req('GET', '/admin', { cookie })).status).toBe(307);
    expect((await req('POST', '/api/admin/photos?propertyId=x&uploadId=00000000-0000-4000-8000-000000000000', { cookie })).status).toBe(401);
    const again = await req('POST', '/api/auth/sign-in/email', { body: { email: emailOf('poc-victim'), password: STRONG } });
    out.bannedSignIn = again.status;
    expect(again.status).toBeGreaterThanOrEqual(400);
    await env.owner`UPDATE "user" SET banned = false WHERE id = ${v.id}`;
  });

  it('admin sa starim kolačićem poslije degradacije owner→admin gubi owner pristup bez ponovne prijave', async () => {
    await makeUser(h.auth, 'poc-demoted', 'owner');
    const cookie = await login('poc-demoted');
    expect((await req('GET', '/admin/tim', { cookie })).status).toBe(200);
    await env.owner`UPDATE "user" SET role = 'admin' WHERE email = ${emailOf('poc-demoted')}`;
    out.demotedTimStatus = (await req('GET', '/admin/tim', { cookie })).status;
    expect(out.demotedTimStatus).toBe(404);
  });

  it('promjena lozinke kroz /api/auth/change-password gasi sve ostale sesije', async () => {
    const a = await login('poc-admin');
    const b = await login('poc-admin');
    const r = await req('POST', '/api/auth/change-password', { cookie: a, body: { currentPassword: STRONG, newPassword: 'Nova-Obala-5528-planina-x' } });
    out.changePasswordStatus = r.status;
    expect(r.status).toBe(200);
    expect((await req('GET', '/admin', { cookie: b })).status).toBe(307);
    expect((await req('GET', '/admin', { cookie: a })).status).toBe(307); // stara sesija gasi se i kod mijenjača (nova je u odgovoru)
  });

  it('kolačić potpisan drugim tajnim ključem i kolačić bez potpisa nisu prihvaćeni', async () => {
    const r1 = await req('GET', '/admin', { cookie: 'ac.session_token=abc.def' });
    const r2 = await req('GET', '/admin', { cookie: 'ac.session_token=' + 'a'.repeat(32) });
    expect([r1.status, r2.status]).toEqual([307, 307]);
  });
});
