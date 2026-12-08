// Faza 4: rate limit u bazi, po putanji (Better Auth customRules, po IP-u) i po emailu (consume).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SIGN_IN_LIMITS } from '@/lib/server/auth';
import { consume, emailIpKey, emailKey, ipKey, tokenIpKey } from '@/lib/server/rate-limit';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../helpers/auth-env';

const env = connect();
const h = makeAuth(env);

beforeAll(async () => {
  await cleanTestData(env);
  await makeUser(h.auth, 'rl', 'admin');
});
afterAll(async () => {
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

const attempt = (path: string, body: unknown, ip: string | null) =>
  h.auth.handler(
    new Request(`${h.baseURL}/api/auth/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: h.baseURL, ...(ip ? { 'x-ac-client-ip': ip } : {}) },
      body: JSON.stringify(body),
    }),
  );
const wrong = (email: string, ip: string | null) => attempt('sign-in/email', { email, password: 'pogresna-lozinka-123' }, ip);

describe('po putanji (po IP-u, u bazi)', () => {
  it('6. prijava sa iste adrese u minuti: 429 + Retry-After; druga adresa nije pogođena', async () => {
    const ip = freshIp();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await wrong(`pathuser${i}@${'p4test.invalid'}`, ip)).status);
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses[5]).toBe(429);
    const limited = await wrong('pathuser9@p4test.invalid', ip);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('x-retry-after'))).toBeGreaterThan(0); // Better Auth limiter; route handler dodaje standardni Retry-After
    expect((await wrong('pathuser10@p4test.invalid', freshIp())).status).toBe(401);
  });

  it('brojač je u bazi (rate_limit), ne u memoriji procesa', async () => {
    const ip = freshIp();
    await wrong('pathuser@p4test.invalid', ip);
    const rows = await env.owner`SELECT key, count FROM rate_limit WHERE key = ${ip + '|/sign-in/email'}`;
    expect(rows).toHaveLength(1);
    expect(Number(rows[0]!.count)).toBe(1);
  });

  it('putanje imaju odvojene bucket-e (promjena lozinke ne troši sign-in limit)', async () => {
    const ip = freshIp();
    const change = { currentPassword: 'x', newPassword: 'y' };
    for (let i = 0; i < 5; i++) await attempt('change-password', change, ip);
    expect((await attempt('change-password', change, ip)).status).toBe(429);
    expect((await wrong('other@p4test.invalid', ip)).status).toBe(401);
  });
});

describe('prijava: email+IP, poseban limit po IP-u, bez zaključavanja tuđeg naloga (nalaz 3)', () => {
  it('napadač sa rotiranim IP-ovima ne zaključava legitimnu prijavu: tačna lozinka sa čistog IP-a prolazi', async () => {
    const email = emailOf('rl');
    const results: number[] = [];
    for (let i = 0; i < 25; i++) results.push((await wrong(i % 2 ? email.toUpperCase() : email, freshIp())).status);
    expect(results.every((s) => s === 401)).toBe(true);
    expect((await attempt('sign-in/email', { email, password: STRONG }, freshIp())).status).toBe(200);
  });

  it('isti IP: 11. pokušaj za isti email je 429 (email+IP), ali drugi email sa tog IP-a još prolazi do IP limita', async () => {
    const ip = freshIp();
    const email = emailOf('rl');
    await env.owner`DELETE FROM rate_limit WHERE key LIKE ${ip + '|%'}`;
    const out: number[] = [];
    for (let i = 0; i < 11; i++) {
      // Better Auth limit po putanji je 5/min po IP-u; ovdje se izoluje email+IP limit direktno kroz consume ključ.
      out.push((await consume(env.db, emailIpKey('sign-in', email, ip), SIGN_IN_LIMITS.emailIp)).allowed ? 1 : 0);
    }
    expect(out).toEqual([...Array(10).fill(1), 0]);
    expect((await consume(env.db, emailIpKey('sign-in', email, freshIp()), SIGN_IN_LIMITS.emailIp)).allowed).toBe(true);
  });

  it('poseban limit po IP-u (password spraying preko mnogih emailova) prije provjere lozinke', async () => {
    const ip = freshIp();
    const r: boolean[] = [];
    for (let i = 0; i < SIGN_IN_LIMITS.ip.max + 1; i++) r.push((await consume(env.db, ipKey('sign-in', ip), SIGN_IN_LIMITS.ip)).allowed);
    expect(r.slice(0, -1).every(Boolean)).toBe(true);
    expect(r.at(-1)).toBe(false);
  });

  it('ključevi su heš: email, IP i token se ne čuvaju čitljivi', () => {
    for (const k of [emailIpKey('sign-in', 'A@B.com', '10.1.2.3'), tokenIpKey('invite-accept', 'tok', '10.1.2.3'), ipKey('x', '10.1.2.3')]) {
      expect(k).not.toMatch(/a@b|10\.1\.2\.3|tok$/);
    }
    expect(emailKey('sign-in', 'A@B.com')).toBe(emailKey('sign-in', ' a@b.com '));
    expect(emailIpKey('s', 'A@B.com', '1.1.1.1')).toBe(emailIpKey('s', ' a@b.com ', '1.1.1.1'));
    expect(emailIpKey('s', 'a@b.com', '1.1.1.1')).not.toBe(emailIpKey('s', 'a@b.com', '1.1.1.2'));
  });

  it('20 neuspjeha za jedan nalog (svi IP-ovi) u satu: tačno JEDAN audit događaj; nasumični emailovi ne pišu ništa', async () => {
    const email = emailOf('rl');
    await env.owner`DELETE FROM rate_limit WHERE key LIKE 'email:sign-in-fail-hour:%'`;
    const [u] = await env.owner`SELECT id FROM "user" WHERE email = ${email}`;
    const countAlerts = async () => Number((await env.owner`SELECT count(*)::int AS n FROM audit_log WHERE action = 'auth.login.repeated_failures' AND entity_id = ${u!.id}`)[0]!.n);
    const before = await countAlerts();
    for (let i = 0; i < 30; i++) await wrong(email, freshIp());
    expect((await countAlerts()) - before).toBe(1);
    const allBefore = Number((await env.owner`SELECT count(*)::int AS n FROM audit_log WHERE action = 'auth.login.repeated_failures'`)[0]!.n);
    for (let i = 0; i < 25; i++) await wrong(`ghost-fixed@${'p4test.invalid'}`, freshIp());
    expect(Number((await env.owner`SELECT count(*)::int AS n FROM audit_log WHERE action = 'auth.login.repeated_failures'`)[0]!.n)).toBe(allBefore);
    await env.owner`DELETE FROM audit_log WHERE action = 'auth.login.repeated_failures' AND entity_id = ${u!.id}`;
  });
});

describe('consume()', () => {
  const limit = { max: 3, windowSec: 60 };
  it('fiksni prozor: dozvoljeno do max, zatim odbijeno; poslije prozora se resetuje', async () => {
    const key = `test:window:${Date.now()}`;
    const t0 = 1_000_000_000_000;
    const r = [];
    for (let i = 0; i < 4; i++) r.push(await consume(env.db, key, limit, t0 + i * 1000));
    expect(r.map((x) => x.allowed)).toEqual([true, true, true, false]);
    expect(r[3]!.retryAfterSec).toBe(57);
    const after = await consume(env.db, key, limit, t0 + 60_000);
    expect(after).toMatchObject({ allowed: true, count: 1 });
    await env.owner`DELETE FROM rate_limit WHERE key = ${key}`;
  });

  it('atomično pod konkurencijom: 25 paralelnih poziva, tačno max dozvoljenih', async () => {
    const key = `test:race:${Date.now()}`;
    const out = await Promise.all(Array.from({ length: 25 }, () => consume(env.db, key, { max: 5, windowSec: 60 })));
    expect(out.filter((x) => x.allowed)).toHaveLength(5);
    await env.owner`DELETE FROM rate_limit WHERE key = ${key}`;
  });
});
