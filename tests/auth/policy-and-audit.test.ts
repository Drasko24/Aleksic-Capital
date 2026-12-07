// Faza 4: politika lozinki kroz stvarne tokove (HIBP mokovan) i audit log bez lozinki, tokena i emailova.
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sanitizeDetails } from '@/lib/server/audit';
import { CreateUserError, createCredentialUser, deactivateUser } from '@/lib/server/auth-internal';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, signIn, STRONG } from '../helpers/auth-env';
import { testUrls } from '../db/guard';

const env = connect();
process.env.DATABASE_URL = testUrls().app; // deactivateUser() audituje kroz procesni getDb()
const NEW = 'Nova-Obala-5528-planina';
const PWNED = 'Procurila-Lozinka-2024-x';
const sha = (p: string) => createHash('sha1').update(p).digest('hex').toUpperCase();
const filler = 'ABCDEF'.repeat(5) + 'ABCDE:9';
let hibp: 'pwned' | 'clean' | 'down' | 'garbage' = 'clean';
const fetchImpl = (async () => {
  if (hibp === 'down') throw new TypeError('fetch failed');
  if (hibp === 'garbage') return new Response('<html>');
  return new Response(hibp === 'pwned' ? `${sha(PWNED).slice(5)}:77\n${filler}` : filler);
}) as unknown as typeof fetch;

const h = makeAuth(env, { password: { hibpEnabled: true, fetchImpl } });
const started = new Date();

beforeAll(() => cleanTestData(env));
afterAll(async () => {
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

const post = (path: string, body: unknown, headers: Headers | Record<string, string> = {}) =>
  h.auth.handler(
    new Request(`${h.baseURL}/api/auth/${path}`, {
      method: 'POST',
      headers: { ...Object.fromEntries(new Headers(headers)), 'content-type': 'application/json', origin: h.baseURL, 'x-ac-client-ip': freshIp() },
      body: JSON.stringify(body),
    }),
  );

describe('politika lozinki kroz stvarne tokove', () => {
  it('kreiranje naloga: kompromitovana, nedostupan servis i neispravan odgovor se odbijaju; čista prolazi', async () => {
    const ctx = await h.auth.$context;
    const make = (name: string, password: string) => createCredentialUser({ email: emailOf(name), name, role: 'admin', password }, { ctx, password: { hibpEnabled: true, fetchImpl } });
    hibp = 'pwned';
    await expect(make('pw1', PWNED)).rejects.toBeInstanceOf(CreateUserError);
    hibp = 'down';
    await expect(make('pw2', STRONG)).rejects.toMatchObject({ code: 'password', message: expect.stringMatching(/nije dostupna/) });
    hibp = 'garbage';
    await expect(make('pw3', STRONG)).rejects.toMatchObject({ code: 'password' });
    expect(await env.owner`SELECT 1 FROM "user" WHERE email LIKE 'pw_@%'`).toHaveLength(0);
    hibp = 'clean';
    await expect(make('pw4', STRONG)).resolves.toBeTruthy();
  });

  it('promjena lozinke: pwned/down/garbage 400 (sesije netaknute), clean 200', async () => {
    await makeUser(h.auth, 'chgpol', 'admin');
    const a = await signIn(h, emailOf('chgpol'), STRONG);
    for (const mode of ['pwned', 'down', 'garbage'] as const) {
      hibp = mode;
      const r = await post('change-password', { currentPassword: STRONG, newPassword: PWNED }, a.headers);
      expect(r.status, mode).toBe(400);
      expect(await h.auth.api.getSession({ headers: a.headers })).toBeTruthy();
    }
    hibp = 'clean';
    expect((await post('change-password', { currentPassword: STRONG, newPassword: NEW }, a.headers)).status).toBe(200);
  });

  it('reset lozinke: pwned se odbija, token ostaje neiskorišten', async () => {
    await makeUser(h.auth, 'rstpol', 'admin');
    await post('request-password-reset', { email: emailOf('rstpol'), redirectTo: `${h.baseURL}/prijava` });
    const token = new URL(h.sent.find((m) => m.email === emailOf('rstpol'))!.url).pathname.split('/').pop()!;
    hibp = 'pwned';
    expect((await post('reset-password', { newPassword: PWNED, token })).status).toBe(400);
    hibp = 'clean';
    expect((await post('reset-password', { newPassword: NEW, token })).status).toBe(200);
  });
});

describe('sanitizeDetails', () => {
  it('odbacuje osjetljive ključeve i vrijednosti koje liče na email/token', () => {
    const out = sanitizeDetails({
      reason: 'INVALID_EMAIL_OR_PASSWORD',
      count: 3,
      ok: true,
      none: null,
      password: 'x',
      newPassword: 'x',
      token: 'abc',
      resetToken: 'abc',
      cookie: 'ac.session_token=abc',
      email: 'a@b.me',
      Authorization: 'Bearer x',
      note: 'korisnik pera@agencija.me je pokušao',
      blob: 'A'.repeat(40),
      nested: { password: 'x' },
      list: ['a@b.me'],
    });
    expect(out).toEqual({ reason: 'INVALID_EMAIL_OR_PASSWORD', count: 3, ok: true, none: null });
  });
});

describe('audit log', () => {
  it('bilježi prijavu, neuspjelu prijavu, odjavu, promjenu i reset lozinke i deaktivaciju, bez povjerljivih podataka', async () => {
    const u = await makeUser(h.auth, 'aud', 'admin');
    hibp = 'clean';
    const bad = await signIn(h, emailOf('aud'), 'pogresna-Lozinka-1');
    expect(bad.res.status).toBe(401);
    const a = await signIn(h, emailOf('aud'), STRONG);
    expect(a.res.status).toBe(200);
    const ch = await post('change-password', { currentPassword: STRONG, newPassword: NEW }, a.headers);
    expect(ch.status).toBe(200);
    const freshCookie = ch.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
    await post('request-password-reset', { email: emailOf('aud'), redirectTo: `${h.baseURL}/prijava` });
    const mail = h.sent.find((m) => m.email === emailOf('aud'))!;
    const resetToken = new URL(mail.url).pathname.split('/').pop()!;
    const rs = await post('reset-password', { newPassword: 'Cetvrta-Obala-1146-zvijezda', token: resetToken });
    expect(rs.status).toBe(200);
    const b = await signIn(h, emailOf('aud'), 'Cetvrta-Obala-1146-zvijezda');
    const out = await post('sign-out', {}, b.headers);
    expect(out.status).toBe(200);
    await deactivateUser(u.id, u.id, { ctx: await h.auth.$context });

    const rows = await env.owner`SELECT actor_id, action, entity, entity_id, details FROM audit_log WHERE at >= ${started} ORDER BY id`;
    const actions = rows.map((r) => r.action as string);
    for (const expected of ['auth.login.failed', 'auth.login.succeeded', 'auth.password.changed', 'auth.password.reset', 'auth.logout', 'user.deactivated']) {
      expect(actions, expected).toContain(expected);
    }
    expect(rows.find((r) => r.action === 'auth.login.succeeded' && r.entity_id === u.id)!.actor_id).toBe(u.id);
    expect(rows.find((r) => r.action === 'auth.login.failed')!.actor_id).toBeNull();

    const dump = JSON.stringify(rows);
    const secrets = [
      STRONG, NEW, 'Cetvrta-Obala-1146-zvijezda', 'pogresna-Lozinka-1', PWNED, resetToken, freshCookie,
      ...[a.cookie, b.cookie].flatMap((c) => c.split('; ').map((kv) => kv.split('=')[1]!)), emailOf('aud'), 'p4test.invalid', '@',
    ];
    for (const s of secrets) expect(dump, s.slice(0, 12)).not.toContain(s);
  });

  it('ac_app ne može mijenjati ni brisati audit log', async () => {
    await expect(env.app`UPDATE audit_log SET action = 'x'`).rejects.toThrow(/permission denied/);
    await expect(env.app`DELETE FROM audit_log`).rejects.toThrow(/permission denied/);
  });
});
