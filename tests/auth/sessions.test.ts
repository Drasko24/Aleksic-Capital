// Faza 4: sesije (24 h apsolutno), atributi kolačića, opoziv pri promjeni/resetu lozinke i deaktivaciji.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEST_SECRET } from '../helpers/next-server';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, signIn, STRONG } from '../helpers/auth-env';
import { testUrls } from '../db/guard';

const env = connect(); // guard (tests/db/guard.ts) se izvršava dok DATABASE_URL još nije test baza
// getStaff() koristi procesni singleton: isti tajni ključ i baseURL kao makeAuth(), pa su kolačići zamjenjivi.
process.env.DATABASE_URL = testUrls().app;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
process.env.BETTER_AUTH_URL = 'http://localhost:3999';
process.env.HIBP_ENABLED = 'false';
const { getStaff } = await import('@/lib/server/authz');
const { deactivateUser } = await import('@/lib/server/auth-internal');

const h = makeAuth(env);
const NEW = 'Nova-Obala-5528-planina';
const HOUR = 3600_000;

beforeAll(() => cleanTestData(env));
afterAll(async () => {
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

const post = (path: string, body: unknown, headers: Headers | Record<string, string>) =>
  h.auth.handler(
    new Request(`${h.baseURL}/api/auth/${path}`, {
      method: 'POST',
      headers: { ...Object.fromEntries(new Headers(headers)), 'content-type': 'application/json', origin: h.baseURL, 'x-ac-client-ip': freshIp() },
      body: JSON.stringify(body),
    }),
  );
const sessionRows = (userId: string) => env.owner`SELECT id, created_at, expires_at, updated_at FROM session WHERE user_id = ${userId} ORDER BY created_at`;

describe('kolačić', () => {
  it('http: ac prefiks, HttpOnly, SameSite=Lax, Path=/, bez Secure', async () => {
    await makeUser(h.auth, 'cookie-http', 'admin');
    const { res } = await signIn(h, emailOf('cookie-http'), STRONG);
    const c = res.headers.getSetCookie().find((x) => x.includes('session_token'))!;
    expect(c).toMatch(/^ac\.session_token=/);
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=Lax/i);
    expect(c).toMatch(/Path=\//i);
    expect(c).not.toMatch(/;\s*Secure/i);
  });

  it('https BETTER_AUTH_URL: Secure + __Secure- prefiks', async () => {
    const hs = makeAuth(env, {}, 'https://localhost:3998');
    const { res } = await signIn(hs, emailOf('cookie-http'), STRONG);
    const c = res.headers.getSetCookie().find((x) => x.includes('session_token'))!;
    expect(c).toMatch(/^__Secure-ac\.session_token=/);
    expect(c).toMatch(/;\s*Secure/i);
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=Lax/i);
  });
});

describe('apsolutnih 24 h', () => {
  it('sesija traje tačno 24 h od createdAt', async () => {
    const u = await makeUser(h.auth, 'abs', 'admin');
    await signIn(h, emailOf('abs'), STRONG);
    const [s] = await sessionRows(u.id);
    expect(new Date(s!.expires_at).getTime() - new Date(s!.created_at).getTime()).toBeCloseTo(24 * HOUR, -4);
  });

  it('aktivnost korisnika ne produžava sesiju (expiresAt i createdAt ostaju isti, i kad je sesija „stara“ preko updateAge)', async () => {
    const u = await makeUser(h.auth, 'activity', 'admin');
    const { headers } = await signIn(h, emailOf('activity'), STRONG);
    // Pomjeri sesiju 23 h unazad: bez disableSessionRefresh Better Auth bi sad produžio expiresAt.
    await env.owner`UPDATE session SET created_at = now() - interval '23 hours', updated_at = now() - interval '23 hours', expires_at = now() + interval '1 hour' WHERE user_id = ${u.id}`;
    const [before] = await sessionRows(u.id);
    for (let i = 0; i < 5; i++) {
      expect(await getStaff(headers)).toMatchObject({ id: u.id, role: 'admin' });
      expect(await h.auth.api.getSession({ headers })).toBeTruthy();
    }
    const [after] = await sessionRows(u.id);
    expect(new Date(after!.expires_at).getTime()).toBe(new Date(before!.expires_at).getTime());
    expect(new Date(after!.created_at).getTime()).toBe(new Date(before!.created_at).getTime());
  });

  it('getStaff odbija sesiju starije od 24 h po createdAt čak i kad je expiresAt u budućnosti, i briše je', async () => {
    const u = await makeUser(h.auth, 'ancient', 'admin');
    const { headers } = await signIn(h, emailOf('ancient'), STRONG);
    expect(await getStaff(headers)).toBeTruthy();
    await env.owner`UPDATE session SET created_at = now() - interval '25 hours', expires_at = now() + interval '5 hours' WHERE user_id = ${u.id}`;
    expect(await getStaff(headers)).toBeNull();
    expect(await sessionRows(u.id)).toHaveLength(0);
  });

  it('granica: tačno 24 h je istekla, 24 h minus sekunda još važi (injektovano vrijeme)', async () => {
    const u = await makeUser(h.auth, 'edge', 'admin');
    const { headers } = await signIn(h, emailOf('edge'), STRONG);
    const [s] = await sessionRows(u.id);
    const created = new Date(s!.created_at).getTime();
    expect(await getStaff(headers, created + 24 * HOUR - 1000)).toBeTruthy();
    expect(await getStaff(headers, created + 24 * HOUR)).toBeNull();
  });

  it('istekla po expiresAt: Better Auth ne vraća sesiju', async () => {
    const u = await makeUser(h.auth, 'expired', 'admin');
    const { headers } = await signIn(h, emailOf('expired'), STRONG);
    await env.owner`UPDATE session SET expires_at = now() - interval '1 minute' WHERE user_id = ${u.id}`;
    expect(await getStaff(headers)).toBeNull();
  });

  it('deaktiviran korisnik sa preživjelom sesijom (red nije obrisan) nema pristup', async () => {
    const u = await makeUser(h.auth, 'ghost', 'admin');
    const { headers } = await signIn(h, emailOf('ghost'), STRONG);
    await env.owner`UPDATE "user" SET banned = true WHERE id = ${u.id}`;
    expect(await getStaff(headers)).toBeNull();
  });

  it('korisnik sa nevaljanom ulogom u bazi nema pristup (CHECK je prva linija, ovo druga)', async () => {
    const u = await makeUser(h.auth, 'badrole', 'admin');
    const { headers } = await signIn(h, emailOf('badrole'), STRONG);
    await env.owner`ALTER TABLE "user" DROP CONSTRAINT user_role_check`;
    try {
      await env.owner`UPDATE "user" SET role = 'customer' WHERE id = ${u.id}`;
      expect(await getStaff(headers)).toBeNull();
    } finally {
      await env.owner`UPDATE "user" SET role = 'admin' WHERE id = ${u.id}`;
      await env.owner`ALTER TABLE "user" ADD CONSTRAINT user_role_check CHECK (role IN ('owner', 'admin'))`;
    }
  });
});

describe('opoziv postojećih sesija', () => {
  it('promjena lozinke odjavljuje sve ostale sesije; trenutna ostaje valjana', async () => {
    const u = await makeUser(h.auth, 'chg', 'admin');
    const a = await signIn(h, emailOf('chg'), STRONG);
    const b = await signIn(h, emailOf('chg'), STRONG);
    const c = await signIn(h, emailOf('chg'), STRONG);
    expect(await sessionRows(u.id)).toHaveLength(3);
    // Klijent NE traži revokeOtherSessions: server ga forsira.
    const res = await post('change-password', { currentPassword: STRONG, newPassword: NEW }, a.headers);
    expect(res.status).toBe(200);
    expect(await h.auth.api.getSession({ headers: b.headers })).toBeNull();
    expect(await h.auth.api.getSession({ headers: c.headers })).toBeNull();
    const fresh = res.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
    expect(await h.auth.api.getSession({ headers: new Headers({ cookie: fresh }) })).toBeTruthy();
    expect((await signIn(h, emailOf('chg'), STRONG)).res.status).toBe(401);
    expect((await signIn(h, emailOf('chg'), NEW)).res.status).toBe(200);
  });

  it('reset lozinke odjavljuje SVE sesije; token je jednokratan', async () => {
    const u = await makeUser(h.auth, 'rst', 'admin');
    const a = await signIn(h, emailOf('rst'), STRONG);
    const b = await signIn(h, emailOf('rst'), STRONG);
    const req = await post('request-password-reset', { email: emailOf('rst'), redirectTo: `${h.baseURL}/prijava` }, {});
    expect(req.status).toBe(200);
    const mail = h.sent.find((m) => m.email === emailOf('rst'))!;
    const token = new URL(mail.url).pathname.split('/').pop()!;
    expect(token.length).toBeGreaterThan(10);

    const done = await post('reset-password', { newPassword: NEW, token }, {});
    expect(done.status).toBe(200);
    expect(await h.auth.api.getSession({ headers: a.headers })).toBeNull();
    expect(await h.auth.api.getSession({ headers: b.headers })).toBeNull();
    expect(await sessionRows(u.id)).toHaveLength(0);
    expect((await signIn(h, emailOf('rst'), STRONG)).res.status).toBe(401);
    expect((await signIn(h, emailOf('rst'), NEW)).res.status).toBe(200);
    expect((await post('reset-password', { newPassword: 'Treca-Obala-8841-more', token }, {})).status).toBeGreaterThanOrEqual(400);
  });

  it('reset za nepostojeći email odgovara isto (bez otkrivanja naloga) i ne šalje mejl', async () => {
    const before = h.sent.length;
    const res = await post('request-password-reset', { email: emailOf('nepostoji'), redirectTo: `${h.baseURL}/prijava` }, {});
    expect(res.status).toBe(200);
    expect(h.sent.length).toBe(before);
  });

  it('SMTP nedostupan: putanja koja šalje mejl se odbija prije slanja', async () => {
    const down = makeAuth(env, { smtpCheck: async () => false });
    const res = await down.auth.handler(
      new Request(`${down.baseURL}/api/auth/request-password-reset`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: down.baseURL, 'x-ac-client-ip': freshIp() },
        body: JSON.stringify({ email: emailOf('rst'), redirectTo: `${down.baseURL}/prijava` }),
      }),
    );
    expect(res.status).toBe(503);
    expect(down.sent).toHaveLength(0);
  });

  it('deaktivacija odmah ubija sesije; getStaff vraća null', async () => {
    const u = await makeUser(h.auth, 'deact', 'admin');
    const a = await signIn(h, emailOf('deact'), STRONG);
    expect(await getStaff(a.headers)).toBeTruthy();
    await deactivateUser(u.id, null);
    expect(await getStaff(a.headers)).toBeNull();
    expect(await sessionRows(u.id)).toHaveLength(0);
  });
});
