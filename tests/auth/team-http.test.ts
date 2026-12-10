// Faza 7 kroz PRAVI `next start`: javni endpointi (Origin, jednak odgovor za nepostojeći nalog, rate limit, SMTP pad),
// tok pozivnice i reseta preko HTTP-a sa stvarnim mejlom iz Mailpita, stranica audita (bez emailova i tokena).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, TEST_SECRET, type TestServer } from '../helpers/next-server';
import { cleanTestData, connect, DOMAIN, emailOf, freshIp, makeAuth, makeUser, signIn, STRONG } from '../helpers/auth-env';
import { testUrls } from '../db/guard';

const env = connect();
const TEST_APP = testUrls().app;
process.env.DATABASE_URL = TEST_APP;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
const PORT = 3381;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.BETTER_AUTH_URL = BASE;
process.env.HIBP_ENABLED = 'false';
const team = await import('@/lib/server/team');
const h = makeAuth(env, {}, BASE);
const MAILPIT = process.env.MAILPIT_API_URL ?? 'http://127.0.0.1:8026';

let server: TestServer;
let down: TestServer;
const post = (path: string, body: unknown, o: { origin?: string | null; base?: string; ip?: string } = {}) =>
  fetch(`${o.base ?? BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(o.origin === null ? {} : { origin: o.origin ?? o.base ?? BASE }), 'x-forwarded-for': o.ip ?? freshIp() },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const normalize = (j: unknown) => JSON.stringify(j);

async function mailFor(to: string): Promise<string> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const list = ((await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json()) as { messages: { ID: string }[] }).messages ?? [];
    if (list[0]) return ((await (await fetch(`${MAILPIT}/api/v1/message/${list[0].ID}`)).json()) as { Text: string }).Text;
    if (Date.now() > deadline) throw new Error(`mejl za ${to} nije stigao`);
    await new Promise((r) => setTimeout(r, 200));
  }
}
const wipe = (to: string) => fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`, { method: 'DELETE' });
const tokenIn = (text: string) => /#t=([A-Za-z0-9_-]{43})/.exec(text)![1]!;

beforeAll(async () => {
  await env.owner`DELETE FROM admin_invitation WHERE email LIKE ${'%@' + DOMAIN}`;
  await cleanTestData(env);
  await makeUser(h.auth, 'th-owner', 'owner');
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1', AUDIT_VIEWER_EMAIL: emailOf('th-owner') });
  down = await startServer(PORT + 1, { TRUSTED_PROXIES: '127.0.0.1', SMTP_HOST: '127.0.0.1', SMTP_PORT: '1' });
}, 240_000);
afterAll(async () => {
  await server?.stop();
  await down?.stop();
  await env.owner`DELETE FROM admin_invitation WHERE email LIKE ${'%@' + DOMAIN}`;
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

describe('javni endpointi: zaštita', () => {
  it.each(['/api/invitations/accept', '/api/password/request', '/api/password/reset'])('%s: bez Origin-a i sa tuđim Origin-om 403; GET nije dozvoljen', async (path) => {
    expect((await post(path, {}, { origin: null })).status).toBe(403);
    expect((await post(path, {}, { origin: 'http://evil.example' })).status).toBe(403);
    expect((await post(path, {}, { origin: BASE.replace('http:', 'https:') })).status).toBe(403);
    expect((await fetch(BASE + path)).status).toBe(405);
  });

  it('neispravno tijelo: 400 (nije JSON, pogrešan oblik tokena, prevelik)', async () => {
    for (const path of ['/api/invitations/accept', '/api/password/request', '/api/password/reset']) {
      expect((await post(path, 'nije json')).status, path).toBe(400);
      expect((await post(path, { token: 'kratak' })).status, path).toBe(400);
      expect((await post(path, { x: 'a'.repeat(20_000) })).status, path).toBe(400);
    }
  });
});

describe('reset lozinke kroz HTTP', () => {
  it('isti odgovor za postojeći i nepostojeći nalog; mejl stiže samo za postojeći; link iz BETTER_AUTH_URL; reset radi jednom i gasi sesije', async () => {
    const u = await makeUser(h.auth, 'th-reset', 'admin');
    const a = await signIn(h, emailOf('th-reset'), STRONG);
    await wipe(emailOf('th-reset'));
    const yes = await post('/api/password/request', { email: emailOf('th-reset') });
    const no = await post('/api/password/request', { email: emailOf('th-nema') });
    expect(yes.status).toBe(200);
    expect(no.status).toBe(200);
    expect(normalize(await yes.json())).toBe(normalize(await no.json()));
    const text = await mailFor(emailOf('th-reset'));
    const link = /(https?:\/\/\S+)/.exec(text)![1]!;
    expect(new URL(link).origin).toBe(BASE);
    const token = tokenIn(text);
    expect((await env.owner`SELECT 1 FROM password_reset WHERE user_id = ${u.id}`).length).toBe(1);
    expect((await env.owner`SELECT 1 FROM password_reset pr JOIN "user" x ON x.id = pr.user_id WHERE x.email = ${emailOf('th-nema')}`).length).toBe(0);

    const NEW = 'Nova-Obala-5528-planina';
    const ok = await post('/api/password/reset', { token, newPassword: NEW });
    expect(ok.status).toBe(200);
    expect(await h.auth.api.getSession({ headers: a.headers })).toBeNull();
    expect((await signIn(h, emailOf('th-reset'), NEW)).res.status).toBe(200);
    const again = await post('/api/password/reset', { token, newPassword: 'Druga-Obala-9921-luka' });
    expect(again.status).toBe(400);
    expect(((await again.json()) as { error: string }).error).toBe('invalid_token');
  });

  it('4. zahtjev za isti email sa ISTOG IP-a u 15 min je 429 sa Retry-After; sa tuđeg IP-a nije (nema zaključavanja tuđeg reseta)', async () => {
    const email = emailOf('th-rl');
    const ip = freshIp();
    const codes: number[] = [];
    let retry: string | null = null;
    for (let i = 0; i < 4; i++) {
      const r = await post('/api/password/request', { email }, { ip });
      codes.push(r.status);
      retry = r.headers.get('retry-after');
    }
    expect(codes).toEqual([200, 200, 200, 429]);
    expect(Number(retry)).toBeGreaterThan(0);
    expect((await post('/api/password/request', { email }, { ip: freshIp() })).status).toBe(200);
  });

  it('mail bombing: poslije 6 zahtjeva za isti email u satu (različiti IP-ovi) mejl se ne šalje, odgovor ostaje isti generički 200', async () => {
    const email = emailOf('th-bomb');
    await makeUser(h.auth, 'th-bomb', 'admin');
    await env.owner`DELETE FROM rate_limit WHERE key LIKE 'email:reset-request-hour:%'`;
    await wipe(email);
    const bodies = new Set<string>();
    for (let i = 0; i < 9; i++) {
      const r = await post('/api/password/request', { email });
      expect(r.status).toBe(200);
      bodies.add(await r.text());
    }
    expect(bodies.size).toBe(1);
    await new Promise((r) => setTimeout(r, 1500));
    const mails = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent('to:' + email)}`)).json()) as { messages?: unknown[] };
    expect(mails.messages).toHaveLength(6);
  });

  it('ista poruka, status, zaglavlja i tijelo za postojeći i nepostojeći nalog; vrijeme odgovora se razlikuje < 50 ms (20 uzoraka po grani, naizmjenično, poređenje medijana)', async () => {
    await makeUser(h.auth, 'th-timing', 'admin');
    const real = emailOf('th-timing');
    const clearEmailBuckets = () => env.owner`DELETE FROM rate_limit WHERE key LIKE 'email-ip:reset-request:%' OR key LIKE 'email:reset-request-hour:%'`;
    const sample = async (email: string) => {
      await clearEmailBuckets();
      const t0 = performance.now();
      const r = await post('/api/password/request', { email });
      const body = await r.text();
      return { ms: performance.now() - t0, status: r.status, body, ct: r.headers.get('content-type'), cc: r.headers.get('cache-control') };
    };
    await sample(real); await sample(emailOf('th-timing-ghost')); // zagrijavanje
    const a: number[] = [];
    const b: number[] = [];
    let ref: { status: number; body: string; ct: string | null; cc: string | null } | undefined;
    for (let i = 0; i < 20; i++) {
      const [x, y] = i % 2 ? [await sample(emailOf(`th-ghost-${i}`)), await sample(real)] : [await sample(real), await sample(emailOf(`th-ghost-${i}`))];
      const [yes, no] = i % 2 ? [y, x] : [x, y];
      a.push(yes.ms);
      b.push(no.ms);
      ref ??= yes;
      for (const r of [yes, no]) expect({ status: r.status, body: r.body, ct: r.ct, cc: r.cc }).toEqual({ status: ref.status, body: ref.body, ct: ref.ct, cc: ref.cc });
    }
    const median = (v: number[]) => [...v].sort((p, q) => p - q)[Math.floor(v.length / 2)]!;
    const mean = (v: number[]) => v.reduce((p, q) => p + q, 0) / v.length;
    const note = `postojeći: medijan ${median(a).toFixed(1)} ms, prosjek ${mean(a).toFixed(1)}; nepostojeći: medijan ${median(b).toFixed(1)} ms, prosjek ${mean(b).toFixed(1)}`;
    console.log(`TIMING reset/request (20+20 uzoraka): ${note}`);
    expect(Math.abs(median(a) - median(b)), note).toBeLessThan(50);
    expect(Math.abs(mean(a) - mean(b)), note).toBeLessThan(50);
    await clearEmailBuckets();
  }, 120_000);

  it('limit po IP-u: zahtjev za reset 10/15 min (11. je 429 i za nepostojeće emailove), izvršenje reseta 20/15 min', async () => {
    const base = `10.${77 + Math.floor(Math.random() * 100)}.${Math.floor(Math.random() * 250)}`; // nasumična podmreža: ip: ključevi su hešovani pa ih cleanup ne hvata
    const ip = `${base}.1`;
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) codes.push((await post('/api/password/request', { email: emailOf(`th-ip-${i}`) }, { ip })).status);
    expect(codes).toEqual([...Array(10).fill(200), 429]);
    const ip2 = `${base}.2`;
    const bogus = 'A'.repeat(43);
    const done: number[] = [];
    for (let i = 0; i < 21; i++) done.push((await post('/api/password/reset', { token: bogus, newPassword: STRONG }, { ip: ip2 })).status);
    expect(done).toEqual([...Array(20).fill(400), 429]);
    // drugi IP nije pogođen
    expect((await post('/api/password/reset', { token: bogus, newPassword: STRONG }, { ip: `${base}.3` })).status).toBe(400);
  });

  it('originalni Better Auth reset endpointi su neupotrebljivi: nema mejla, nema reda u verification, lažiran verification red ne mijenja lozinku', async () => {
    const u = await makeUser(h.auth, 'th-ba', 'admin');
    const email = emailOf('th-ba');
    await wipe(email);
    const authPost = (path: string, body: unknown) => post(path, body);
    const r1 = await authPost('/api/auth/request-password-reset', { email, redirectTo: `${BASE}/reset-lozinke` });
    const r2 = await authPost('/api/auth/forget-password', { email, redirectTo: `${BASE}/reset-lozinke` });
    for (const r of [r1, r2]) expect(r.status, 'treba odbijanje (4xx/404)').toBeGreaterThanOrEqual(400);
    await new Promise((r) => setTimeout(r, 800));
    const inbox = ((await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()) as { messages: unknown[] }).messages;
    expect(inbox).toHaveLength(0);
    expect(await env.owner`SELECT 1 FROM verification WHERE identifier LIKE 'reset-password:%' AND value = ${u.id}`).toHaveLength(0);
    // napadač koji bi mogao upisati verification red (pretpostavka najgoreg): endpoint ipak ne smije promijeniti lozinku
    await env.owner`INSERT INTO verification (id, identifier, value, expires_at) VALUES ('ba-forged', 'reset-password:forgedtoken123', ${u.id}, now() + interval '1 hour')`;
    const r3 = await authPost('/api/auth/reset-password', { newPassword: 'Napadac-Lozinka-4471-zima', token: 'forgedtoken123' });
    const r4 = await fetch(`${BASE}/api/auth/reset-password/forgedtoken123?callbackURL=${encodeURIComponent(BASE)}`, { redirect: 'manual', headers: { 'x-forwarded-for': freshIp() } });
    expect(r3.status).toBeGreaterThanOrEqual(400);
    expect(r4.status).toBe(404);
    expect(r3.status).toBe(404);
    for (const r of [r1, r2]) expect(r.status).toBe(404);
    await env.owner`DELETE FROM verification WHERE id = 'ba-forged'`;
    expect((await signIn(h, email, STRONG)).res.status).toBe(200);
    expect((await signIn(h, email, 'Napadac-Lozinka-4471-zima')).res.status).toBe(401);
  });

  it('SMTP nedostupan: jasna poruka (503), aplikacija radi dalje, bez reda u bazi', async () => {
    const dBase = `http://127.0.0.1:${PORT + 1}`;
    await makeUser(h.auth, 'th-smtp', 'admin');
    const r = await post('/api/password/request', { email: emailOf('th-smtp') }, { base: dBase });
    expect(r.status).toBe(503);
    expect(((await r.json()) as { message: string }).message).toMatch(/mejla trenutno nije dostupno/);
    expect((await fetch(`${dBase}/robots.txt`)).status).toBe(200);
    expect(down.log()).not.toContain(emailOf('th-smtp'));
  });
});

describe('pozivnica kroz HTTP', () => {
  it('mejl iz Mailpita → prihvatanje preko API-ja: uloga iz pozivnice, pogrešan email odbijen, ponovna upotreba odbijena', async () => {
    const owner = (await env.owner`SELECT id FROM "user" WHERE email = ${emailOf('th-owner')}`)[0]!.id as string;
    const email = emailOf('th-inv');
    await wipe(email);
    const issued = await team.createInvitation(env.db, owner, { email, role: 'admin' });
    // Slanje kroz proces servera nije dio ovog testa (to radi Action); isporuku radi stvarni SMTP iz testnog procesa.
    expect(await team.deliverInvitation(env.db, issued, 'Vlasnik', owner, { origin: BASE })).toBe(true);
    const token = tokenIn(await mailFor(email));
    expect(token).toBe(issued.token);

    const wrongMail = await post('/api/invitations/accept', { token, email: emailOf('th-drugi'), name: 'Neko', password: STRONG });
    expect(wrongMail.status).toBe(400);
    expect(((await wrongMail.json()) as { error: string }).error).toBe('invalid_invitation');
    const sneaky = await post('/api/invitations/accept', { token, email, name: 'Primalac', password: STRONG, role: 'owner' });
    expect(sneaky.status).toBe(201);
    expect((await env.owner`SELECT role FROM "user" WHERE email = ${email}`)[0]!.role).toBe('admin');
    const reuse = await post('/api/invitations/accept', { token, email, name: 'Primalac', password: STRONG });
    expect(reuse.status).toBe(400);
    expect((await signIn(h, email, STRONG)).res.status).toBe(200);
  });

  it('nalaz 3: pogrešni pokušaji sa tuđeg IP-a ne zaključavaju legitimno prihvatanje (limit je po tokenu+IP-u, ne po emailu)', async () => {
    const owner = (await env.owner`SELECT id FROM "user" WHERE email = ${emailOf('th-owner')}`)[0]!.id as string;
    const email = emailOf('th-inv-lock');
    const issued = await team.createInvitation(env.db, owner, { email, role: 'admin' });
    const attackerIp = freshIp();
    const bad: number[] = [];
    for (let i = 0; i < 11; i++) bad.push((await post('/api/invitations/accept', { token: issued.token, email: emailOf('th-drugi'), name: 'Napadac', password: STRONG }, { ip: attackerIp })).status);
    expect(bad.slice(0, 10).every((s) => s === 400)).toBe(true);
    expect(bad[10]).toBe(429); // napadačev IP+token je ograničen
    const legit = await post('/api/invitations/accept', { token: issued.token, email, name: 'Legitiman', password: STRONG }, { ip: freshIp() });
    expect(legit.status).toBe(201);
  });

  it('konkurentno prihvatanje preko HTTP-a: tačno jedan 201', async () => {
    const owner = (await env.owner`SELECT id FROM "user" WHERE email = ${emailOf('th-owner')}`)[0]!.id as string;
    const email = emailOf('th-race');
    const issued = await team.createInvitation(env.db, owner, { email, role: 'admin' });
    const rs = await Promise.all(Array.from({ length: 6 }, () => post('/api/invitations/accept', { token: issued.token, email, name: 'Trka', password: STRONG })));
    expect(rs.map((r) => r.status).filter((s) => s === 201)).toHaveLength(1);
    expect(rs.map((r) => r.status).filter((s) => s === 400)).toHaveLength(5);
    expect(await env.owner`SELECT 1 FROM "user" WHERE email = ${email}`).toHaveLength(1);
  });

  it('istekla pozivnica: 400 istim odgovorom', async () => {
    const owner = (await env.owner`SELECT id FROM "user" WHERE email = ${emailOf('th-owner')}`)[0]!.id as string;
    const email = emailOf('th-exp');
    const issued = await team.createInvitation(env.db, owner, { email, role: 'admin' });
    await env.owner`UPDATE admin_invitation SET expires_at = now() - interval '1 minute' WHERE id = ${issued.id}`;
    const r = await post('/api/invitations/accept', { token: issued.token, email, name: 'Kasno', password: STRONG });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { error: string }).error).toBe('invalid_invitation');
  });
});

describe('stranice', () => {
  it('javne stranice su dostupne gostu, noindex; audit i tim su samo za owner-a; audit ne sadrži emailove ni tokene', async () => {
    for (const p of ['/pozivnica', '/zaboravljena-lozinka', '/reset-lozinke']) {
      const res = await fetch(BASE + p);
      expect(res.status, p).toBe(200);
      expect(await res.text(), p).toMatch(/noindex/);
    }
    await makeUser(h.auth, 'th-admin', 'admin');
    const owner = await signIn(h, emailOf('th-owner'), STRONG);
    const admin = await signIn(h, emailOf('th-admin'), STRONG);
    const get = (p: string, cookie?: string) => fetch(BASE + p, { redirect: 'manual', headers: cookie ? { cookie } : {} });
    expect((await get('/admin/audit')).status).toBe(404);
    expect((await get('/admin/audit', admin.cookie)).status).toBe(404);
    // Drugi vlasnik (druga adresa) ne vidi audit, ali vidi Tim.
    await makeUser(h.auth, 'th-owner2', 'owner');
    const owner2 = await signIn(h, emailOf('th-owner2'), STRONG);
    expect((await get('/admin/audit', owner2.cookie)).status).toBe(404);
    expect((await get('/admin/tim', owner2.cookie)).status).toBe(200);
    expect((await get('/admin/tim', admin.cookie)).status).toBe(404);
    expect((await get('/admin/nalog')).status).toBe(404);
    expect((await get('/admin/nalog', admin.cookie)).status).toBe(200);
    const page = await get('/admin/audit?n=200', owner.cookie);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('Prijava');
    expect(html).not.toContain(DOMAIN);
    const table = /<table[\s\S]*<\/table>/.exec(html)![0];
    expect(table.length).toBeGreaterThan(500);
    expect(table).not.toMatch(/[A-Za-z0-9_-]{32,}/); // nijedan token niti hash u tabeli
    expect(table).not.toContain('@');
    const tim = await (await get('/admin/tim', owner.cookie)).text();
    expect(tim).toContain('Pozovi člana');
  });
});
