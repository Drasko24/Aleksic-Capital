// Faza 4/§15.D: Secure kolačić i TRUSTED_PROXIES iza lokalnog Caddy-ja (`tls internal`), samo lokalni test.
// Traži Docker i sliku caddy:2-alpine. Od faze 8 test je OBAVEZAN nezavisno od CI varijable: bez slike PADA (nikad se ne preskače).
import { execFileSync, spawnSync } from 'node:child_process';
import { request } from 'node:https';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanTestData, connect, emailOf, makeAuth, makeUser, STRONG } from '../helpers/auth-env';
import { ACTIONS_FILE, buildActionRequest, form, parseActionResponse, validFields } from '../helpers/server-action';
import { DIST, startServer, type TestServer } from '../helpers/next-server';

const haveCaddy = spawnSync('docker', ['image', 'inspect', 'caddy:2-alpine'], { stdio: 'ignore' }).status === 0;

// Bez slike test PADA.
describe('preduslov: Docker slika caddy:2-alpine', () => {
  it('postoji (test se ne preskače)', () => {
    expect(haveCaddy, 'Docker slika caddy:2-alpine nije dostupna (docker pull caddy:2-alpine); Caddy test je obavezan').toBe(true);
  });
});

const env = connect();
const APP_PORT = 3351;
const HTTPS = 8443;
const NAME = 'ac-caddy-p4test';
let app: TestServer;

/** HTTPS zahtjev prema Caddy-ju; certifikat je od internog CA, pa se u OVOM lokalnom testu ne validira. */
function https(method: string, p: string, headers: Record<string, string> = {}, body?: string | Buffer) {
  return new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string; cipher: string }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: HTTPS, servername: 'localhost', path: p, method, headers: { host: `localhost:${HTTPS}`, ...headers }, rejectUnauthorized: false, agent: false }, (res) => {
      const protocol = (res.socket as import('node:tls').TLSSocket).getProtocol() ?? ''; // socket je još živ u callbacku odgovora
      let data = '';
      res.on('data', (d) => (data += d));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: data, cipher: protocol }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
const signIn = (email: string, password: string, extra: Record<string, string> = {}) =>
  https('POST', '/api/auth/sign-in/email', { 'content-type': 'application/json', origin: `https://localhost:${HTTPS}`, ...extra }, JSON.stringify({ email, password }));

describe('iza Caddy-ja (tls internal)', () => {
  beforeAll(async () => {
    await cleanTestData(env);
    app = await startServer(APP_PORT, {
      BETTER_AUTH_URL: `https://localhost:${HTTPS}`,
      // Lista dodatnih pouzdanih hopova (npr. CDN ispred Caddy-ja); Caddy upisuje SAMO adresu koju vidi, a ne svoju.
      // Ovdje je to nepovezana adresa (TEST-NET-3), pa je „klijent“ (Docker gateway) prvi nepouzdani unos.
      TRUSTED_PROXIES: '203.0.113.200',
    });
    const h = makeAuth(env);
    await makeUser(h.auth, 'caddy', 'admin');
    spawnSync('docker', ['rm', '-f', NAME], { stdio: 'ignore' });
    // Mac (Docker Desktop): kontejner dolazi do hosta preko host.docker.internal. Linux (CI): host-gateway je bridge IP, a Next sluša
  // samo na 127.0.0.1, pa Caddy dijeli mrežu hosta (isti 127.0.0.1) i ne treba mu port mapiranje.
  const linux = process.platform === 'linux';
  execFileSync(
    'docker',
    [
      'run', '-d', '--name', NAME,
      ...(linux ? ['--network', 'host'] : ['-p', `127.0.0.1:${HTTPS}:${HTTPS}`]),
      '-e', `UPSTREAM_PORT=${APP_PORT}`,
      '-e', `UPSTREAM_HOST=${linux ? '127.0.0.1' : 'host.docker.internal'}`,
      '-v', `${path.resolve('tests/caddy/Caddyfile')}:/etc/caddy/Caddyfile:ro`,
      '--add-host', 'host.docker.internal:host-gateway',
      'caddy:2-alpine',
    ],
    { stdio: 'ignore' },
  );
    for (let i = 0; i < 60; i++) {
      try { if ((await https('GET', '/robots.txt')).status === 200) return; } catch {}
      await new Promise((r) => setTimeout(r, 500));
    }
    // Caddy piše na stderr, pa se uzimaju oba toka; uz njih i stanje kontejnera (exit code).
    const logs = spawnSync('docker', ['logs', '--tail', '80', NAME], { encoding: 'utf8' });
    const state = spawnSync('docker', ['inspect', '-f', 'status={{.State.Status}} exit={{.State.ExitCode}} oom={{.State.OOMKilled}} error={{.State.Error}}', NAME], { encoding: 'utf8' });
    throw new Error(`Caddy nije podignut. ${state.stdout.trim()}\n--- docker logs ---\n${(logs.stdout ?? '') + (logs.stderr ?? '')}`.slice(-2000));
  }, 180_000);
  afterAll(async () => {
    spawnSync('docker', ['rm', '-f', NAME], { stdio: 'ignore' });
    await app?.stop();
    await env.owner`DELETE FROM audit_log WHERE entity = 'property' AND entity_id IN (SELECT id FROM property WHERE title LIKE 'P5caddy%')`;
    await env.owner`DELETE FROM property WHERE title LIKE 'P5caddy%'`;
    await cleanTestData(env);
    await env.app.end();
    await env.owner.end();
  });

  it('TLS je stvaran (TLSv1.2+), a aplikacija vidi HTTPS preko proxyja', async () => {
    const r = await https('GET', '/adminSs');
    expect(r.status).toBe(200);
    expect(r.cipher).toMatch(/^TLSv1\.[23]$/);
  });

  it('prijava preko HTTPS: kolačić je __Secure-ac.session_token sa Secure, HttpOnly, SameSite=Lax, Path=/', async () => {
    const r = await signIn(emailOf('caddy'), STRONG);
    expect(r.status).toBe(200);
    const cookies = ([] as string[]).concat(r.headers['set-cookie'] ?? []);
    const c = cookies.find((x) => x.includes('session_token'))!;
    expect(c).toMatch(/^__Secure-ac\.session_token=/);
    expect(c).toMatch(/;\s*Secure/i);
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=Lax/i);
    expect(c).toMatch(/Path=\//i);
    expect(c).not.toMatch(/Domain=/i);
    // sesija radi preko HTTPS i otvara /admin
    const page = await https('GET', '/admin', { cookie: c.split(';')[0]! });
    expect(page.status).toBe(200);
    expect(page.body).toContain('Administracija');
  });

  it('falsifikovani X-Forwarded-For od klijenta ne postaje IP: Caddy ga prepisuje, aplikacija vidi adresu koju je Caddy vidio', async () => {
    await env.owner`DELETE FROM rate_limit WHERE key LIKE '%|/sign-in/email'`;
    await signIn(emailOf('caddy'), 'pogresna-lozinka-1', { 'x-forwarded-for': '6.6.6.6', 'x-real-ip': '7.7.7.7', 'x-ac-client-ip': '8.8.8.8' });
    const keys = (await env.owner`SELECT key FROM rate_limit WHERE key LIKE '%|/sign-in/email'`).map((r) => r.key as string);
    expect(keys).toHaveLength(1);
    expect(keys[0]).not.toMatch(/^(6\.6\.6\.6|7\.7\.7\.7|8\.8\.8\.8)\|/);
    expect(keys[0]).toMatch(/^(\d{1,3}\.){3}\d{1,3}\|\/sign-in\/email$/); // stvarna peer adresa kako je vidi Caddy (Docker gateway)
  });

  it('iza proxyja limit po putanji radi po stvarnoj adresi: 6. pokušaj 429 uprkos rotiranju lažnog X-Forwarded-For', async () => {
    await env.owner`DELETE FROM rate_limit WHERE key LIKE '%|/sign-in/email'`;
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await signIn(`nepoznat${i}@p4test.invalid`, 'pogresna-lozinka-1', { 'x-forwarded-for': `6.6.6.${i}` })).status);
    expect(codes.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(codes.slice(5)).toEqual([429, 429]);
  });

// Server Actions kroz Caddy: Next poredi Origin sa Host/X-Forwarded-Host, pa ispravan Origin (https://localhost:8443)
// prolazi, a tuđi se odbija. Mutacija se provjerava u bazi, ne samo po statusu.
  const propCount = async () => Number((await env.owner`SELECT count(*)::int AS n FROM property WHERE title LIKE 'P5caddy%'`)[0]!.n);
  async function callThroughCaddy(origin: string | null, cookieHeader: string, title: string) {
    const req = await buildActionRequest(ACTIONS_FILE, 'createPropertyAction', [null, form(validFields({ title }))], { base: `https://localhost:${HTTPS}`, dist: DIST, cookie: cookieHeader, origin });
    const res = await https('POST', req.path, req.headers, req.body);
    const redirect = res.headers['x-action-redirect'];
    return parseActionResponse<{ ok: boolean }>(res.status, res.body, typeof redirect === 'string' ? redirect : null);
  }
  it('ispravan Origin kroz Caddy prolazi i upisuje nacrt; tuđi i lažni Origin se odbijaju bez upisa', async () => {
    await env.owner`DELETE FROM rate_limit WHERE key LIKE '%|/sign-in/email' OR key LIKE 'email:%'`; // prethodni test je potrošio limit prijava
    const signed = await signIn(emailOf('caddy'), STRONG);
    expect(signed.status).toBe(200);
    const cookie = ([] as string[]).concat(signed.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]).join('; ');
    expect(cookie).toContain('__Secure-ac.session_token');
    const before = await propCount();

    const ok = await callThroughCaddy(`https://localhost:${HTTPS}`, cookie, 'P5caddy ispravan');
    expect(ok.redirect, ok.text.slice(0, 300)).toMatch(/\/admin\/nekretnine\//);
    expect(await propCount()).toBe(before + 1);

    for (const origin of ['https://evil.example', `https://localhost:${HTTPS}.evil.example`, 'https://localhost:9999', 'https://sub.localhost:8443', 'null']) {
      const r = await callThroughCaddy(origin, cookie, 'P5caddy tudji ' + origin.length);
      expect(r.redirect, origin).toBeNull();
      expect(r.value?.ok ?? false, origin).toBe(false);
      expect(await propCount(), origin).toBe(before + 1);
    }
  });

  it('Origin iste adrese a druge šeme (http://localhost:8443) je odbijen: Next provjerava samo host, šemu provjerava authz sloj', async () => {
    // Next ne provjerava šemu Origina za Server Actions (isti host, druga šema prolazi). Zato adminAction/ownerAction traže
    // tačan origin (šema + host + port) iz BETTER_AUTH_URL/TRUSTED_ORIGINS. Test fiksira da šema stvarno blokira upis.
    await env.owner`DELETE FROM rate_limit WHERE key LIKE '%|/sign-in/email' OR key LIKE 'email:%'`;
    const signed = await signIn(emailOf('caddy'), STRONG);
    const cookie = ([] as string[]).concat(signed.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]).join('; ');
    const before = await propCount();
    const bad = await callThroughCaddy('http://localhost:8443', cookie, 'P5caddy http sema');
    expect(bad.redirect).toBeNull();
    expect(bad.value?.ok ?? false).toBe(false);
    expect(await propCount()).toBe(before);
    const good = await callThroughCaddy('https://localhost:8443', cookie, 'P5caddy https sema');
    expect(good.redirect).not.toBeNull();
    expect(await propCount()).toBe(before + 1);
  });
});
