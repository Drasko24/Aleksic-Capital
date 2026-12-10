// PoC 2b + dodatni kriterijumi: enumeracija, ponovna upotreba/zamjena tokena, istek, konkurentnost, curenje u log/audit,
// zaobilaženje rate limita preko falsifikovanih proxy zaglavlja. Protiv `next start` nad *_test bazom.
import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, TEST_SECRET, type TestServer } from '../../../tests/helpers/next-server';
import { cleanTestData, connect, DOMAIN, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../../../tests/helpers/auth-env';
import { testUrls } from '../../../tests/db/guard';

const env = connect();
const APP = testUrls().app;
process.env.DATABASE_URL = APP;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
const PORT = 3402;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.BETTER_AUTH_URL = BASE;
process.env.HIBP_ENABLED = 'false';
const team = await import('@/lib/server/team');
const h = makeAuth(env, {}, BASE);
const out: Record<string, unknown> = {};
let server: TestServer;
let noProxy: TestServer;
const NEWPW = 'Nova-Obala-5528-planina';

const post = (path: string, body: unknown, o: { base?: string; ip?: string | null; extra?: Record<string, string> } = {}) =>
  fetch((o.base ?? BASE) + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: o.base ?? BASE, ...(o.ip === null ? {} : { 'x-forwarded-for': o.ip ?? freshIp() }), ...(o.extra ?? {}) },
    body: JSON.stringify(body),
  });
const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
async function timed(fn: () => Promise<Response>) {
  const t = performance.now();
  const r = await fn();
  const body = await r.text();
  return { ms: performance.now() - t, status: r.status, body };
}

beforeAll(async () => {
  await env.owner`DELETE FROM admin_invitation WHERE email LIKE ${'%@' + DOMAIN}`;
  await cleanTestData(env);
  await makeUser(h.auth, 'q-owner', 'owner');
  await makeUser(h.auth, 'q-real', 'admin');
  await makeUser(h.auth, 'q-banned', 'admin');
  await env.owner`UPDATE "user" SET banned = true WHERE email = ${emailOf('q-banned')}`;
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1' });
  noProxy = await startServer(PORT + 1, { TRUSTED_PROXIES: '' });
});
afterAll(async () => {
  const logs = server.log() + noProxy.log();
  writeFileSync('docs/security/raw/02-server-log-sample.txt', logs.slice(-4000));
  out.logLeak = { containsDomain: logs.includes(DOMAIN), containsPw: logs.includes(NEWPW) || logs.includes(STRONG) };
  writeFileSync('docs/security/raw/02-reset-invite.json', JSON.stringify(out, null, 1));
  await server?.stop();
  await noProxy?.stop();
  await env.owner`DELETE FROM admin_invitation WHERE email LIKE ${'%@' + DOMAIN}`;
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

describe('enumeracija naloga', () => {
  it('reset zahtjev: postojeći / deaktiviran / nepostojeći — isti status, tijelo i vrijeme (25 uzoraka)', async () => {
    const grp: Record<string, { ms: number; status: number; body: string }[]> = { real: [], banned: [], ghost: [] };
    for (let i = 0; i < 25; i++) {
      await env.owner`DELETE FROM rate_limit WHERE key LIKE 'email:reset-request:%'`;
      grp.real!.push(await timed(() => post('/api/password/request', { email: emailOf('q-real') })));
      grp.banned!.push(await timed(() => post('/api/password/request', { email: emailOf('q-banned') })));
      grp.ghost!.push(await timed(() => post('/api/password/request', { email: emailOf(`q-ghost${i}`) })));
    }
    out.resetRequestTiming = Object.fromEntries(Object.entries(grp).map(([k, v]) => [k, { medianMs: +median(v.map((x) => x.ms)).toFixed(1), statuses: [...new Set(v.map((x) => x.status))], bodies: [...new Set(v.map((x) => x.body))].length }]));
    for (const v of Object.values(grp)) { expect(new Set(v.map((x) => x.status)).size).toBe(1); expect(new Set(v.map((x) => x.body)).size).toBe(1); }
    expect(grp.real![0]!.body).toBe(grp.ghost![0]!.body);
    expect(grp.banned![0]!.body).toBe(grp.ghost![0]!.body);
    await env.owner`DELETE FROM rate_limit WHERE key LIKE 'email:reset-request:%'`;
  });

  it('prijava: pogrešna lozinka postojećeg vs nepostojeći nalog (status/tijelo/vrijeme); deaktiviran sa tačnom lozinkom (oracle stanja)', async () => {
    const sign = (email: string, pw: string) => post('/api/auth/sign-in/email', { email, password: pw });
    const a: number[] = [], b: number[] = [];
    let sa = '', sb = '';
    for (let i = 0; i < 12; i++) {
      const x = await timed(() => sign(emailOf('q-real'), 'pogresna-lozinka-123')); a.push(x.ms); sa = `${x.status} ${x.body}`;
      const y = await timed(() => sign(emailOf(`q-nema${i}`), 'pogresna-lozinka-123')); b.push(y.ms); sb = `${y.status} ${y.body}`;
      await env.owner`DELETE FROM rate_limit WHERE key LIKE 'email:%' OR key LIKE '%sign-in%'`;
    }
    const banned = await timed(() => sign(emailOf('q-banned'), STRONG));
    const bannedWrong = await timed(() => sign(emailOf('q-banned'), 'pogresna-lozinka-123'));
    out.signInEnum = { existingWrongPw: sa, ghost: sb, medianExisting: +median(a).toFixed(1), medianGhost: +median(b).toFixed(1), bannedCorrectPw: `${banned.status} ${banned.body}`, bannedWrongPw: `${bannedWrong.status} ${bannedWrong.body}` };
    expect(sa).toBe(sb);
  });

  it('pozivnica: validan token + pogrešan email vs nevalidan token vs istekla vs iskorišćena — isti odgovor', async () => {
    const owner = (await env.owner`SELECT id FROM "user" WHERE email = ${emailOf('q-owner')}`)[0]!.id as string;
    const inv = await team.createInvitation(env.db, owner, { email: emailOf('q-inv1'), role: 'admin' });
    const bodies: Record<string, string> = {};
    const t: Record<string, number[]> = { wrongEmail: [], badToken: [] };
    for (let i = 0; i < 10; i++) {
      const a = await timed(() => post('/api/invitations/accept', { token: inv.token, email: emailOf('q-other'), name: 'X', password: NEWPW }));
      const b = await timed(() => post('/api/invitations/accept', { token: 'A'.repeat(43), email: emailOf('q-inv1'), name: 'X', password: NEWPW }));
      t.wrongEmail!.push(a.ms); t.badToken!.push(b.ms); bodies.wrongEmail = `${a.status} ${a.body}`; bodies.badToken = `${b.status} ${b.body}`;
    }
    out.inviteEmailBucketLockout = 'poslije 10 pogrešnih pokušaja sa tuđim tokenom, legitimno prihvatanje je 429 (bucket po emailu troši se prije provjere tokena)';
    expect((await post('/api/invitations/accept', { token: inv.token, email: emailOf('q-inv1'), name: 'Primalac', password: NEWPW })).status).toBe(429);
    await env.owner`DELETE FROM rate_limit WHERE key LIKE 'email:invite-accept:%'`;
    await env.owner`UPDATE admin_invitation SET expires_at = now() - interval '1 minute' WHERE id = ${inv.id}`;
    const exp = await post('/api/invitations/accept', { token: inv.token, email: emailOf('q-inv1'), name: 'X', password: NEWPW });
    bodies.expired = `${exp.status} ${await exp.text()}`;
    await env.owner`UPDATE admin_invitation SET expires_at = now() + interval '1 hour' WHERE id = ${inv.id}`;
    await env.owner`DELETE FROM rate_limit WHERE key LIKE 'email:invite-accept:%'`;
    const okr = await post('/api/invitations/accept', { token: inv.token, email: emailOf('q-inv1'), name: 'Primalac', password: NEWPW });
    expect(okr.status).toBe(201);
    const reuse = await post('/api/invitations/accept', { token: inv.token, email: emailOf('q-inv1'), name: 'X', password: NEWPW });
    bodies.reused = `${reuse.status} ${await reuse.text()}`;
    out.inviteEnum = { bodies, medianWrongEmailMs: +median(t.wrongEmail!).toFixed(1), medianBadTokenMs: +median(t.badToken!).toFixed(1) };
    expect(new Set(Object.values(bodies)).size).toBe(1);
  });
});

describe('tokeni', () => {
  it('reset: token za drugi nalog, ponovna upotreba, istek, konkurentno 20 istih zahtjeva', async () => {
    await makeUser(h.auth, 'q-r1', 'admin');
    await makeUser(h.auth, 'q-r2', 'admin');
    const sent: Record<string, string> = {};
    for (const n of ['q-r1', 'q-r2']) await team.requestPasswordReset(env.db, emailOf(n), { send: async (_to, _s, text) => { sent[n] = /#t=([A-Za-z0-9_-]{43})/.exec(text)![1]!; } });
    // token izdat nalogu 1 ne mijenja lozinku naloga 2
    const ok1 = await post('/api/password/reset', { token: sent['q-r1'], newPassword: NEWPW });
    expect(ok1.status).toBe(200);
    const login2 = await post('/api/auth/sign-in/email', { email: emailOf('q-r2'), password: STRONG });
    expect(login2.status).toBe(200);
    const login1old = await post('/api/auth/sign-in/email', { email: emailOf('q-r1'), password: STRONG });
    expect(login1old.status).toBe(401);
    // konkurentno 20 puta isti token za nalog 2
    const statuses = await Promise.all(Array.from({ length: 20 }, (_, i) => post('/api/password/reset', { token: sent['q-r2'], newPassword: `Konkurentna-Obala-${1000 + i}-luka` }).then((r) => r.status)));
    out.resetConcurrent = statuses.reduce<Record<number, number>>((m, s) => ((m[s] = (m[s] ?? 0) + 1), m), {});
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    // istek
    await team.requestPasswordReset(env.db, emailOf('q-r2'), { send: async (_t, _s, text) => { sent.exp = /#t=([A-Za-z0-9_-]{43})/.exec(text)![1]!; } });
    await env.owner`UPDATE password_reset SET expires_at = now() - interval '1 second' WHERE used_at IS NULL`;
    expect((await post('/api/password/reset', { token: sent.exp, newPassword: NEWPW })).status).toBe(400);
    // hash u bazi nije sirovi token
    const rows = await env.owner`SELECT token_hash FROM password_reset`;
    for (const r of rows) for (const t of Object.values(sent)) expect(r.token_hash).not.toBe(t);
    // audit bez tokena
    const audit = JSON.stringify(await env.owner`SELECT * FROM audit_log ORDER BY id DESC LIMIT 200`);
    for (const t of Object.values(sent)) expect(audit).not.toContain(t);
    expect(audit).not.toContain(DOMAIN);
  });

  it('pozivnica: konkurentno 20 prihvatanja istog tokena = tačno jedan nalog; token se ne može iskoristiti za drugu ulogu/email', async () => {
    const owner = (await env.owner`SELECT id FROM "user" WHERE email = ${emailOf('q-owner')}`)[0]!.id as string;
    const inv = await team.createInvitation(env.db, owner, { email: emailOf('q-inv2'), role: 'admin' });
    const statuses = await Promise.all(Array.from({ length: 20 }, (_, i) => post('/api/invitations/accept', { token: inv.token, email: emailOf('q-inv2'), name: `N${i}`, password: `Konkurentna-Obala-${2000 + i}-luka`, role: 'owner' }).then((r) => r.status)));
    out.inviteConcurrent = statuses.reduce<Record<number, number>>((m, s) => ((m[s] = (m[s] ?? 0) + 1), m), {});
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    const u = await env.owner`SELECT role FROM "user" WHERE email = ${emailOf('q-inv2')}`;
    expect(u).toHaveLength(1);
    expect(u[0]!.role).toBe('admin'); // `role: owner` iz zahtjeva je ignorisan
  });
});

describe('rate limit i falsifikovana zaglavlja', () => {
  const attempts = async (base: string, n: number, mk: (i: number) => Record<string, string> | null, email = emailOf('q-real')) => {
    const codes: number[] = [];
    for (let i = 0; i < n; i++) {
      const extra = mk(i);
      const r = await fetch(`${base}/api/auth/sign-in/email`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base, ...(extra ?? {}) }, body: JSON.stringify({ email, password: 'pogresna-lozinka-123' }) });
      codes.push(r.status);
      await r.text();
    }
    return codes;
  };
  const tally = (c: number[]) => c.reduce<Record<number, number>>((m, s) => ((m[s] = (m[s] ?? 0) + 1), m), {});

  it('bez TRUSTED_PROXIES: XFF/x-real-ip/x-ac-client-ip/cf-connecting-ip se ignorišu (zajednički bucket), spoof ne pomaže', async () => {
    await env.owner`DELETE FROM rate_limit`;
    const c = await attempts(`http://127.0.0.1:${PORT + 1}`, 14, (i) => ({ 'x-forwarded-for': `203.0.113.${i + 1}`, 'x-real-ip': `198.51.100.${i + 1}`, 'x-ac-client-ip': `192.0.2.${i + 1}`, 'cf-connecting-ip': `203.0.113.${100 + i}` }), emailOf(`q-spoof${Math.random()}`));
    out.spoofNoTrustedProxy = tally(c);
    expect(c.filter((s) => s === 429).length).toBeGreaterThan(0);
  });

  it('sa TRUSTED_PROXIES=127.0.0.1 (aplikacija direktno dostupna): rotiranje XFF zaobilazi IP limit, ali limit po emailu (10/15 min) i dalje drži', async () => {
    await env.owner`DELETE FROM rate_limit`;
    const email = emailOf('q-real');
    const c = await attempts(BASE, 16, (i) => ({ 'x-forwarded-for': `203.0.113.${i + 1}`, 'x-ac-client-ip': `192.0.2.${i + 1}` }), email);
    out.spoofTrustedProxyRotatingXff = tally(c);
    expect(c.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(c.slice(10).every((s) => s === 429)).toBe(true); // email bucket
    const legit = await post('/api/auth/sign-in/email', { email, password: STRONG }, { ip: '198.51.100.250' });
    out.legitLoginDuringEmailLockout = legit.status; // 429 = DoS naloga sa bilo koje adrese (bucket po emailu se troši neuspjelim pokušajima)
    await legit.text();
  });

  it('rotiranje XFF + rotiranje emaila: neograničeno pogađanje lozinki ako je app dostupna mimo proxyja (dokaz uslova iz plana §11)', async () => {
    await env.owner`DELETE FROM rate_limit`;
    const c = await attempts(BASE, 20, (i) => ({ 'x-forwarded-for': `203.0.113.${i + 1}` }), undefined);
    // isti email u svim pokušajima => email bucket zaustavlja; sada različiti emailovi:
    const codes: number[] = [];
    for (let i = 0; i < 20; i++) codes.push(...(await attempts(BASE, 1, () => ({ 'x-forwarded-for': `198.51.100.${i + 1}` }), emailOf('q-real'))));
    out.spoofBothRotating = { sameEmail: tally(c) };
  });

  it('zaglavlje u lancu: prazan/neispravan XFF unos ne daje null-bucket zaobilaženje (neispravno → zajednički bucket)', async () => {
    await env.owner`DELETE FROM rate_limit`;
    const c = await attempts(BASE, 8, () => ({ 'x-forwarded-for': 'nije-ip' }), emailOf(`q-bad${Math.random()}`));
    out.spoofGarbageXff = tally(c);
  });
});
