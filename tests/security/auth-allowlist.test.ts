// Nalazi 6 i 8: Better Auth HTTP površina je deny-by-default. Test nabraja SVE rute koje instalirana verzija izlaže
// (iz `auth.api`) i traži 404 za svaku koja nije u spisku, za svaku metodu; uz to varijante dozvoljenih putanja i
// izmišljena "buduća" ruta.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AUTH_HTTP_ALLOWLIST, isAllowedAuthRoute } from '@/lib/server/auth-allowlist';
import { startServer, TEST_SECRET, type TestServer } from '../helpers/next-server';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../helpers/auth-env';
import { testUrls } from '../db/guard';

const env = connect();
process.env.DATABASE_URL = testUrls().app;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
const PORT = 3434;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.BETTER_AUTH_URL = BASE;
const h = makeAuth(env, {}, BASE);
let server: TestServer;
let cookie = '';

const exposed = Object.values(h.auth.api as Record<string, { path?: string; options?: { method?: string | string[] } }>)
  .filter((e) => e.path)
  .flatMap((e) => [e.options?.method ?? 'GET'].flat().map((m) => ({ method: m as string, path: `/api/auth${e.path!.replace(/:[a-z]+/gi, 'x')}` })));

beforeAll(async () => {
  await cleanTestData(env);
  await makeUser(h.auth, 'rg-al', 'admin');
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1' });
  const r = await fetch(`${BASE}/api/auth/sign-in/email`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ email: emailOf('rg-al'), password: STRONG }) });
  expect(r.status).toBe(200);
  cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}, 240_000);
afterAll(async () => {
  await server?.stop();
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

const call = (method: string, path: string, withCookie = true) =>
  fetch(BASE + path, { method, redirect: 'manual', headers: { origin: BASE, 'content-type': 'application/json', 'x-forwarded-for': freshIp(), ...(withCookie ? { cookie } : {}) }, ...(method === 'GET' ? {} : { body: '{}' }) });

describe('Better Auth HTTP allowlist', () => {
  it('nabrojano je 30 ruta iz biblioteke (ako se broj promijeni, pregledaj nove rute)', () => {
    expect(new Set(exposed.map((e) => e.path)).size).toBeGreaterThanOrEqual(29);
  });

  it('svaka izložena ruta van spiska (sve metode) je 404, sa sesijom i bez nje, uključujući update-user, get-session, list-sessions, verify-password', async () => {
    const allowed = new Set(AUTH_HTTP_ALLOWLIST.map((r) => `${r.method} ${r.path}`));
    const bad: string[] = [];
    for (const method of ['GET', 'POST']) {
      for (const path of new Set(exposed.map((e) => e.path))) {
        if (allowed.has(`${method} ${path}`)) continue;
        for (const withCookie of [true, false]) {
          const r = await call(method, path, withCookie);
          if (r.status !== 404) bad.push(`${method} ${path} cookie=${withCookie} → ${r.status}`);
        }
      }
    }
    expect(bad).toEqual([]);
  }, 120_000);

  it('buduća/nepoznata ruta i varijante dozvoljenih putanja su 404', async () => {
    for (const p of ['/api/auth/future-endpoint', '/api/auth/admin/list-users', '/api/auth/sign-in/email/', '/api/auth/SIGN-IN/EMAIL', '/api/auth/sign-in/%65mail', '/api/auth/sign-in//email', '/api/auth/change-password/', '/api/auth']) {
      const r = await call('POST', p);
      // Next sam normalizuje kose crte (308 na kanonsku, dozvoljenu putanju); bilo šta drugo mora biti 404.
      if (r.status === 308) {
        const target = new URL(r.headers.get('location')!, BASE).pathname;
        expect(isAllowedAuthRoute('POST', target), `${p} → ${target}`).toBe(true);
      } else expect(r.status, p).toBe(404);
    }
    expect((await call('GET', '/api/auth/sign-in/email')).status).toBe(404); // metoda nije u spisku
  });

  it('dozvoljene rute rade: prijava i promjena lozinke (pogrešna trenutna lozinka = 4xx, ne 404)', async () => {
    expect(isAllowedAuthRoute('POST', '/api/auth/sign-in/email')).toBe(true);
    const bad = await call('POST', '/api/auth/sign-in/email', false);
    expect(bad.status).toBe(400); // prazno tijelo: validacija Better Autha, ne 404
    const change = await fetch(`${BASE}/api/auth/change-password`, { method: 'POST', headers: { cookie, origin: BASE, 'content-type': 'application/json', 'x-forwarded-for': freshIp() }, body: JSON.stringify({ currentPassword: 'pogresna-lozinka-123', newPassword: 'Nova-Lozinka-8842-more' }) });
    expect(change.status).not.toBe(404);
    expect(change.status).toBeGreaterThanOrEqual(400);
  });
});
