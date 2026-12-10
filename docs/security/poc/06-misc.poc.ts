// PoC: neograničeno čitanje tijela (javni endpointi, Better Auth), sirov token sesije bez potpisa, update-user name, atributi kolačića,
// zaobilaženje proxy.ts (x-middleware-subrequest, kodirane putanje) i dodatni pogledi.
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, TEST_SECRET, type TestServer } from '../../../tests/helpers/next-server';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../../../tests/helpers/auth-env';
import { testUrls } from '../../../tests/db/guard';

const env = connect();
process.env.DATABASE_URL = testUrls().app;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
const PORT = 3407;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.BETTER_AUTH_URL = BASE;
const h = makeAuth(env, {}, BASE);
const out: Record<string, unknown> = {};
let server: TestServer;
const rssMb = () => Number(execFileSync('ps', ['-o', 'rss=', '-p', String(server.pid)]).toString().trim()) / 1024;

beforeAll(async () => {
  await cleanTestData(env);
  await makeUser(h.auth, 'm-admin', 'admin');
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1' });
});
afterAll(async () => {
  writeFileSync('docs/security/raw/06-misc.json', JSON.stringify(out, null, 1));
  await server?.stop();
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

async function chunked(path: string, totalMb: number, ct = 'application/json') {
  const chunk = new Uint8Array(1024 * 1024).fill(0x20); // razmaci: prolazi JSON
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({ pull(c) { if (sent >= totalMb) return c.close(); sent++; c.enqueue(chunk); } });
  const t0 = Date.now();
  const before = rssMb();
  let peak = before;
  const timer = setInterval(() => (peak = Math.max(peak, rssMb())), 50);
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'content-type': ct, origin: BASE, 'x-forwarded-for': freshIp() }, body, duplex: 'half' } as RequestInit).catch((e) => ({ status: `err ${(e as Error).message}`, text: async () => '' }));
  clearInterval(timer);
  await new Promise((x) => setTimeout(x, 800));
  return { status: (r as Response).status, ms: Date.now() - t0, rssBeforeMB: +before.toFixed(0), rssPeakMB: +peak.toFixed(0), rssAfterMB: +rssMb().toFixed(0), sentMB: sent };
}

describe('neograničeno tijelo zahtjeva (bez Content-Length, chunked)', () => {
  it('javni endpointi i Better Auth čitaju cijelo tijelo prije provjere veličine', async () => {
    out.chunked150MB_passwordRequest = await chunked('/api/password/request', 150);
    out.chunked150MB_inviteAccept = await chunked('/api/invitations/accept', 150);
    out.chunked150MB_signIn = await chunked('/api/auth/sign-in/email', 150);
  });
});

describe('sesija i kolačić', () => {
  it('sirov token sesije (bez HMAC potpisa) nije prihvaćen; atributi kolačića; get-session izlaže token vlasniku', async () => {
    const r = await fetch(`${BASE}/api/auth/sign-in/email`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ email: emailOf('m-admin'), password: STRONG }) });
    const setCookie = r.headers.getSetCookie();
    out.cookieAttributes = setCookie.map((c) => c.replace(/=[^;]+/, '=<redacted>'));
    const cookie = setCookie.map((c) => c.split(';')[0]).join('; ');
    const sess = (await (await fetch(`${BASE}/api/auth/get-session`, { headers: { cookie } })).json()) as { session: { token: string } };
    out.getSessionExposesRawToken = typeof sess.session?.token === 'string';
    const raw = sess.session.token;
    const unsigned = await fetch(`${BASE}/admin`, { redirect: 'manual', headers: { cookie: `ac.session_token=${raw}` } });
    const unsigned2 = await fetch(`${BASE}/api/auth/get-session`, { headers: { cookie: `ac.session_token=${raw}` } });
    out.rawTokenWithoutSignature = { adminPage: unsigned.status, getSession: (await unsigned2.text()).slice(0, 40) };
    expect(unsigned.status).toBe(307);
  });

  it('update-user: name bez ograničenja dužine?', async () => {
    const r = await fetch(`${BASE}/api/auth/sign-in/email`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() }, body: JSON.stringify({ email: emailOf('m-admin'), password: STRONG }) });
    const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const u = await fetch(`${BASE}/api/auth/update-user`, { method: 'POST', headers: { cookie, origin: BASE, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'N'.repeat(300_000), image: 'javascript:alert(1)' }) });
    const stored = (await env.owner`SELECT length(name) AS n, image FROM "user" WHERE email = ${emailOf('m-admin')}`)[0]!;
    out.updateUser = { status: u.status, storedNameLength: stored.n, storedImage: stored.image };
    await env.owner`UPDATE "user" SET name = 'm-admin', image = NULL WHERE email = ${emailOf('m-admin')}`;
  });
});

describe('proxy.ts nije autorizacija', () => {
  it('x-middleware-subrequest i kodirane/varijantne putanje bez prave sesije nikad ne vraćaju admin sadržaj', async () => {
    const forged = 'ac.session_token=forged.value';
    const paths = ['/admin', '/admin/', '/ADMIN', '/%61dmin', '/admin%2F', '//admin', '/admin/./tim', '/admin/%2e%2e/admin/tim', '/admin;x=1', '/admin/tim', '/admin/audit', '/_next/data/x/admin.json'];
    const res: Record<string, string> = {};
    for (const p of paths) {
      for (const [label, headers] of [['nocookie', {}], ['forged', { cookie: forged }], ['subrequest', { 'x-middleware-subrequest': 'middleware:middleware:middleware:middleware:middleware', cookie: forged }], ['subrequest-proxy', { 'x-middleware-subrequest': 'src/proxy:src/proxy:src/proxy:src/proxy:src/proxy' }]] as const) {
        const r = await fetch(BASE + p, { redirect: 'manual', headers: { 'x-forwarded-for': freshIp(), ...headers } });
        const t = await r.text();
        res[`${p} [${label}]`] = `${r.status}${/Oglasi|Administracija|Tim<|Audit/.test(t) && r.status === 200 ? ' ADMIN-CONTENT' : ''}`;
      }
    }
    out.proxyBypass = res;
    expect(Object.values(res).some((v) => v.includes('ADMIN-CONTENT'))).toBe(false);
  });
});
