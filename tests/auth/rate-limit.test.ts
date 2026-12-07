// Faza 4: rate limit u bazi, po putanji (Better Auth customRules, po IP-u) i po emailu (consume).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { consume, emailKey } from '@/lib/server/rate-limit';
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

  it('putanje imaju odvojene bucket-e (reset ne troši sign-in limit)', async () => {
    const ip = freshIp();
    for (let i = 0; i < 3; i++) await attempt('request-password-reset', { email: `other${i}@p4test.invalid`, redirectTo: `${h.baseURL}/prijava` }, ip);
    expect((await attempt('request-password-reset', { email: 'other9@p4test.invalid', redirectTo: `${h.baseURL}/prijava` }, ip)).status).toBe(429);
    expect((await wrong('other@p4test.invalid', ip)).status).toBe(401);
  });
});

describe('po emailu (u bazi), nezavisno od IP-a', () => {
  it('11. pokušaj za isti email sa različitih adresa: 429, iako nijedna adresa nije prešla limit po putanji', async () => {
    const email = emailOf('rl');
    const results: number[] = [];
    for (let i = 0; i < 11; i++) results.push((await wrong(i % 2 ? email.toUpperCase() : email, freshIp())).status);
    expect(results.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(results[10]).toBe(429);
    // Ni ispravna lozinka ne zaobilazi limit
    expect((await attempt('sign-in/email', { email, password: STRONG }, freshIp())).status).toBe(429);
  });

  it('ključ je hash: email se ne čuva čitljiv u rate_limit', async () => {
    const keys = (await env.owner`SELECT key FROM rate_limit WHERE key LIKE 'email:%'`).map((r) => r.key as string);
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) {
      expect(k).toMatch(/^email:[a-z-]+:[0-9a-f]{64}$/);
      expect(k).not.toContain('p4test');
    }
    expect(emailKey('sign-in', 'A@B.com')).toBe(emailKey('sign-in', ' a@b.com '));
  });

  it('zahtjev za reset: 4. u 15 min za isti email je 429, mejl se šalje najviše 3 puta', async () => {
    const email = emailOf('rl');
    const sent0 = h.sent.length;
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) codes.push((await attempt('request-password-reset', { email, redirectTo: `${h.baseURL}/prijava` }, freshIp())).status);
    expect(codes).toEqual([200, 200, 200, 429]);
    expect(h.sent.length - sent0).toBe(3);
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
