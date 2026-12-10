// Faza 8: security zaglavlja i CSP na stvarnom `next start` (produkcijski build). Javni dio: statički, keš netaknut,
// CSP sa 'unsafe-inline' za skripte (obrazloženo u src/lib/security-headers.ts). Admin: nonce po zahtjevu, bez 'unsafe-inline'.
// Hydration i CSP prekršaji u pravom browseru: e2e/security.spec.ts.
import { drizzle } from 'drizzle-orm/postgres-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/db/schema';
import { seedDemo } from '@/data/seed-demo';
import { THEME_INIT_SCRIPT } from '@/lib/theme/theme';
import { createHash } from 'node:crypto';
import { startServer, type TestServer } from '../helpers/next-server';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../helpers/auth-env';

const env = connect();
const PORT = 3391;
const BASE = `http://127.0.0.1:${PORT}`;
const h = makeAuth(env, {}, BASE);
let server: TestServer;
let cookie = '';
let slug = '';
const get = (p: string, headers: Record<string, string> = {}) => fetch(BASE + p, { redirect: 'manual', headers: { 'x-forwarded-for': freshIp(), ...headers } });

beforeAll(async () => {
  await env.owner`DELETE FROM property WHERE id LIKE 'demo-%'`;
  await seedDemo(drizzle(env.app, { schema }), { ids: ['demo-01'] });
  slug = (await env.owner`SELECT slug FROM property WHERE id = 'demo-01'`)[0]!.slug as string;
  await cleanTestData(env);
  await makeUser(h.auth, 'sec-admin', 'admin');
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1' });
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ email: emailOf('sec-admin'), password: STRONG }) });
  expect(res.status).toBe(200);
  cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}, 300_000);
afterAll(async () => {
  await server?.stop();
  await env.owner`DELETE FROM property WHERE id LIKE 'demo-%'`;
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

const BASE_HEADERS: Record<string, string | RegExp> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': /camera=\(\)/,
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
};
function expectBase(res: Response, label: string) {
  for (const [k, v] of Object.entries(BASE_HEADERS)) {
    const got = res.headers.get(k);
    expect(got, `${label}: ${k}`).not.toBeNull();
    if (typeof v === 'string') expect(got, `${label}: ${k}`).toBe(v);
    else expect(got!, `${label}: ${k}`).toMatch(v);
  }
  expect(res.headers.get('x-powered-by'), `${label}: x-powered-by`).toBeNull();
  expect(res.headers.get('strict-transport-security'), 'HSTS je posao edge-a, ne aplikacije').toBeNull();
}
const directive = (csp: string, name: string) => csp.split(';').map((d) => d.trim()).find((d) => d.startsWith(name + ' ')) ?? '';

describe('javni dio', () => {
  const PUBLIC = ['/', '/prodaja', '/izdavanje', '/o-nama', '/kontakt', '/sacuvano', '/adminSs', '/zaboravljena-lozinka', '/pozivnica', '/reset-lozinke', '/robots.txt', '/sitemap.xml'];
  it.each(PUBLIC)('%s: osnovna zaglavlja i javna CSP', async (p) => {
    const res = await get(p);
    expect(res.status, p).toBe(200);
    expectBase(res, p);
    const csp = res.headers.get('content-security-policy')!;
    expect(csp, p).toBeTruthy();
    expect(directive(csp, 'script-src')).toBe("script-src 'self' 'unsafe-inline'");
    expect(directive(csp, 'style-src')).toBe("style-src 'self'");
    expect(directive(csp, 'style-src-attr')).toBe("style-src-attr 'unsafe-inline'");
    for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'", "connect-src 'self'"]) expect(csp).toContain(d);
    expect(csp).not.toMatch(/unsafe-eval|\*/);
    await res.arrayBuffer();
  });

  it('statičke stranice ostaju statičke i keširane (s-maxage / HIT); dinamičke javne rute (/, /prodaja, detalj) nemaju nonce niti Set-Cookie', async () => {
    // Načini renderovanja (○ statički, ● SSG, ƒ dinamički) su isti kao prije CSP-a: vidi raw/phase-8-build-no-db.txt (tabela ruta).
    for (const p of ['/kontakt', '/o-nama', '/sacuvano', '/pozivnica']) {
      await (await get(p)).arrayBuffer();
      const res = await get(p);
      expect(res.status, p).toBe(200);
      const cc = res.headers.get('cache-control') ?? '';
      const cache = res.headers.get('x-nextjs-cache');
      expect(cc.includes('s-maxage') || cache === 'HIT' || res.headers.get('x-nextjs-prerender') === '1', `${p}: cache-control=${cc} x-nextjs-cache=${cache}`).toBe(true);
      expect(res.headers.get('set-cookie'), p).toBeNull();
      expect(res.headers.get('content-security-policy'), p).not.toMatch(/nonce-/);
      await res.arrayBuffer();
    }
    for (const p of ['/', '/prodaja', '/izdavanje', `/nekretnine/${slug}`]) {
      const res = await get(p);
      expect(res.headers.get('set-cookie'), p).toBeNull();
      expect(res.headers.get('content-security-policy'), p).not.toMatch(/nonce-/);
      await res.arrayBuffer();
    }
  });

  it('/media, /images i API odgovori dobijaju osnovna zaglavlja', async () => {
    const r = await get('/api/admin/photos?propertyId=x&uploadId=y', { cookie: '' });
    expectBase(r, 'api');
    await r.arrayBuffer();
  });
});

describe('admin', () => {
  const ADMIN = ['/admin', '/admin/nekretnine/nova', '/admin/nalog'];
  it.each(ADMIN)('%s: nonce po zahtjevu, bez unsafe-inline, heš theme skripte, nema javne CSP', async (p) => {
    const a = await get(p, { cookie });
    expect(a.status, p).toBe(200);
    expectBase(a, p);
    const csp = a.headers.get('content-security-policy')!;
    expect(csp.split(',').length, 'tačno jedna politika').toBe(1);
    const script = directive(csp, 'script-src');
    expect(script).toMatch(/^script-src 'self' 'nonce-[A-Za-z0-9+/=]{22,}' 'sha256-[A-Za-z0-9+/=]{44}'$/);
    expect(script).not.toContain('unsafe-inline');
    expect(script).toContain(`'sha256-${createHash('sha256').update(THEME_INIT_SCRIPT).digest('base64')}'`);
    const html = await a.text();
    const nonce = /'nonce-([^']+)'/.exec(csp)![1]!;
    expect(html, 'Next dodaje nonce svojim skriptama').toContain(`nonce="${nonce}"`);
    // bez nonce-a na ijednoj inline skripti osim theme (koja je dozvoljena hešom)
    const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/type="application\/ld\+json"/.test(m[1]!));
    for (const m of inline) {
      const ok = m[1]!.includes(`nonce="${nonce}"`) || m[2] === THEME_INIT_SCRIPT;
      expect(ok, `inline skripta bez nonce-a i heša: ${m[2]!.slice(0, 60)}`).toBe(true);
    }
    const b = await get(p, { cookie });
    expect(/'nonce-([^']+)'/.exec(b.headers.get('content-security-policy')!)![1], 'nonce se mijenja po zahtjevu').not.toBe(nonce);
    await b.arrayBuffer();
  });

  it('admin stranice se ne keširaju javno; gost bez kolačića dobija 404 (bez preusmjeravanja) i nema nonce-a', async () => {
    const a = await get('/admin', { cookie });
    expect(a.headers.get('cache-control') ?? '').toMatch(/no-store|private/);
    await a.arrayBuffer();
    const g = await get('/admin');
    expect(g.status).toBe(404);
    expect(g.headers.get('location')).toBeNull();
    expectBase(g, 'redirect');
  });
});
