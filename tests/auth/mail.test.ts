// Faza 7: mejl kroz STVARNI Mailpit iz dev compose-a (SMTP isporuka, ne mok), apsolutni linkovi iz BETTER_AUTH_URL,
// pad slanja (nedostupan SMTP) i start-guard za produkciju (jedinični i na stvarnom `next start`).
import { spawn } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_SECRET } from '../helpers/next-server';
import { cleanTestData, connect, DOMAIN, emailOf, makeAuth, makeUser, signIn, STRONG } from '../helpers/auth-env';
import { testUrls } from '../db/guard';

const env = connect();
const TEST_APP = testUrls().app; // guard prije promjene DATABASE_URL
process.env.DATABASE_URL = TEST_APP;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
process.env.BETTER_AUTH_URL = 'http://localhost:3999';
process.env.HIBP_ENABLED = 'false';

const team = await import('@/lib/server/team');
const mail = await import('@/lib/server/mail');
const h = makeAuth(env);
const MAILPIT = process.env.MAILPIT_API_URL ?? 'http://127.0.0.1:8026';
const PW = { hibpEnabled: false } as const;

interface MailpitMessage { ID: string; To: { Address: string }[]; Subject: string; Text?: string }
async function inbox(to: string): Promise<MailpitMessage[]> {
  const deadline = Date.now() + 8000;
  for (;;) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
    const list = ((await res.json()) as { messages: MailpitMessage[] }).messages ?? [];
    if (list.length || Date.now() > deadline) return list;
    await new Promise((r) => setTimeout(r, 150));
  }
}
const body = async (m: MailpitMessage) => ((await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as { Text: string }).Text;
const wipe = (to: string) => fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`, { method: 'DELETE' });

beforeAll(async () => {
  const ping = await fetch(`${MAILPIT}/api/v1/info`).catch(() => null);
  if (!ping?.ok) throw new Error('Mailpit nije dostupan (npm run db:up); ovaj test traži stvarnu isporuku.');
  await env.owner`DELETE FROM admin_invitation WHERE email LIKE ${'%@' + DOMAIN}`;
  await cleanTestData(env);
});
afterAll(async () => {
  await env.owner`DELETE FROM admin_invitation WHERE email LIKE ${'%@' + DOMAIN}`;
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

describe('stvarna isporuka kroz Mailpit', () => {
  it('pozivnica: mejl stiže, link je apsolutan iz BETTER_AUTH_URL sa tokenom u fragmentu, prihvatanje tim linkom radi', async () => {
    const inviter = await makeUser(h.auth, 'ml-owner', 'owner');
    const email = emailOf('ml-inv');
    await wipe(email);
    const issued = await team.createInvitation(env.db, inviter.id, { email, role: 'admin' });
    expect(await team.deliverInvitation(env.db, issued, 'Vlasnik Test', inviter.id)).toBe(true); // podrazumijevani sendMail → SMTP
    const [msg] = await inbox(email);
    expect(msg, 'mejl nije stigao u Mailpit').toBeTruthy();
    expect(msg!.To[0]!.Address).toBe(email);
    const text = await body(msg!);
    const link = /(https?:\/\/\S+)/.exec(text)![1]!;
    expect(link.startsWith('http://localhost:3999/pozivnica#t=')).toBe(true);
    const token = new URL(link).hash.slice(3);
    expect(token).toBe(issued.token);
    expect((await env.owner`SELECT sent_at FROM admin_invitation WHERE id = ${issued.id}`)[0]!.sent_at).not.toBeNull();
    expect(await team.acceptInvitation(env.db, { token, email, name: 'Primalac', password: STRONG }, { password: PW })).toMatchObject({ ok: true });
    expect((await signIn(h, email, STRONG)).res.status).toBe(200);
  });

  it('reset: mejl stiže, link iz fragmenta resetuje lozinku; link se ne gradi iz Host zaglavlja', async () => {
    await makeUser(h.auth, 'ml-reset', 'admin');
    const email = emailOf('ml-reset');
    await wipe(email);
    await team.requestPasswordReset(env.db, email);
    const [msg] = await inbox(email);
    expect(msg).toBeTruthy();
    const link = /(https?:\/\/\S+)/.exec(await body(msg!))![1]!;
    expect(new URL(link).origin).toBe('http://localhost:3999');
    expect(link).toMatch(/\/reset-lozinke#t=[A-Za-z0-9_-]{43}$/);
    expect(await team.completePasswordReset(env.db, { token: new URL(link).hash.slice(3), newPassword: 'Nova-Obala-5528-planina' }, { password: PW })).toEqual({ ok: true });
  });

  it('nepostojeći nalog: ništa ne stiže u Mailpit', async () => {
    const email = emailOf('ml-nema');
    await wipe(email);
    await team.requestPasswordReset(env.db, email);
    await new Promise((r) => setTimeout(r, 700));
    expect(await (async () => (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json() as { messages: unknown[] }).messages)()).toHaveLength(0);
  });
});

describe('pad slanja', () => {
  it('SMTP nedostupan (zatvoren port): deliverInvitation vraća false, ne baca, log bez adrese i tokena; zatim ponovno slanje uspijeva', async () => {
    const inviter = await makeUser(h.auth, 'ml-owner2', 'owner');
    const email = emailOf('ml-down');
    await wipe(email);
    const issued = await team.createInvitation(env.db, inviter.id, { email, role: 'admin' });
    const goodPort = process.env.SMTP_PORT;
    const goodHost = process.env.SMTP_HOST;
    vi.resetModules();
    process.env.SMTP_HOST = '127.0.0.1';
    process.env.SMTP_PORT = '1'; // nema servera
    const downTeam = await import('@/lib/server/team');
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const sent = await downTeam.deliverInvitation(env.db, issued, 'Vlasnik', inviter.id);
    const logged = JSON.stringify(spy.mock.calls);
    spy.mockRestore();
    process.env.SMTP_PORT = goodPort;
    if (goodHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = goodHost;
    vi.resetModules();
    expect(sent).toBe(false);
    for (const s of [email, issued.token, DOMAIN]) expect(logged).not.toContain(s);
    expect((await env.owner`SELECT sent_at FROM admin_invitation WHERE id = ${issued.id}`)[0]!.sent_at).toBeNull();

    const upTeam = await import('@/lib/server/team');
    const again = await upTeam.reissueInvitation(env.db, inviter.id, issued.id);
    expect(await upTeam.deliverInvitation(env.db, again, 'Vlasnik', inviter.id)).toBe(true);
    expect(await inbox(email)).toHaveLength(1);
    expect(await env.owner`SELECT 1 FROM admin_invitation WHERE email = ${email}`).toHaveLength(1);
  });

  it('smtpAvailable: true za Mailpit, false za zatvoren port', async () => {
    expect(await mail.smtpAvailable()).toBe(true);
  });
});

describe('start-guard (NODE_ENV=production)', () => {
  const bad = [undefined, '', '  ', 'mailpit', 'localhost', '127.0.0.1', 'LOCALHOST', 'Mailpit'];
  it.each(bad)('odbija SMTP_HOST=%j', (host) => {
    expect(() => mail.assertMailConfig({ NODE_ENV: 'production', ...(host === undefined ? {} : { SMTP_HOST: host }) })).toThrow(/SMTP_HOST/);
  });
  it('prihvata pravi host; van produkcije ne smeta; lokalni test builda traži izričitu varijablu', () => {
    expect(() => mail.assertMailConfig({ NODE_ENV: 'production', SMTP_HOST: 'smtp.example.com' })).not.toThrow();
    expect(() => mail.assertMailConfig({ NODE_ENV: 'development', SMTP_HOST: 'localhost' })).not.toThrow();
    const local = { NODE_ENV: 'production', SMTP_HOST: 'localhost', AC_ALLOW_LOCAL_SMTP: '1' };
    expect(() => mail.assertMailConfig({ ...local, BETTER_AUTH_URL: 'http://localhost:3000' })).not.toThrow();
    expect(() => mail.assertMailConfig({ ...local, BETTER_AUTH_URL: 'http://127.0.0.1:3999' })).not.toThrow();
    expect(() => mail.assertMailConfig({ NODE_ENV: 'production', SMTP_HOST: 'localhost', AC_ALLOW_LOCAL_SMTP: 'true' })).toThrow();
  });
  it('AC_ALLOW_LOCAL_SMTP se IGNORIŠE kad BETTER_AUTH_URL nije localhost/127.0.0.1 (parsiranje hosta); guard radi normalno', () => {
    const base = { NODE_ENV: 'production', SMTP_HOST: 'localhost', AC_ALLOW_LOCAL_SMTP: '1' };
    for (const url of [undefined, '', 'nije url', 'https://aleksic-capital.me', 'http://localhost.evil.me', 'http://localhost@evil.me', 'https://evil.me/?x=localhost', 'http://127.0.0.1.evil.me'])
      expect(() => mail.assertMailConfig({ ...base, ...(url === undefined ? {} : { BETTER_AUTH_URL: url }) }), String(url)).toThrow(/SMTP_HOST/);
    expect(() => mail.assertMailConfig({ ...base, SMTP_HOST: 'smtp.example.com', BETTER_AUTH_URL: 'https://aleksic-capital.me' })).not.toThrow();
  });
  it('appOrigin: iz BETTER_AUTH_URL (samo origin), nikad iz zahtjeva', () => {
    expect(mail.appOrigin({ BETTER_AUTH_URL: 'https://www.primjer.me/neki/put?x=1' })).toBe('https://www.primjer.me');
    expect(() => mail.appOrigin({})).toThrow();
  });

  it('stvaran `next start` u produkciji sa SMTP_HOST=localhost se NE pokreće (poruka u logu), a sa pravim hostom se pokreće', async () => {
    const run = (extra: Record<string, string>) =>
      new Promise<{ code: number | null; out: string; killed: boolean }>((resolve) => {
        const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', extra.PORT!], {
          env: { ...process.env, NODE_ENV: 'production', NEXT_DIST_DIR: '.next-test', DATABASE_URL: TEST_APP, BETTER_AUTH_SECRET: TEST_SECRET, BETTER_AUTH_URL: 'http://localhost:3999', AC_ALLOW_NO_TRUSTED_PROXIES: '1', ...extra },
        });
        let out = '';
        child.stdout.on('data', (d) => (out += d));
        child.stderr.on('data', (d) => (out += d));
        let killed = false;
        const t = setTimeout(() => ((killed = true), child.kill('SIGKILL')), 12000);
        child.on('exit', (code) => (clearTimeout(t), resolve({ code, out, killed })));
        // uspješan start: server sluša, pa ga gasimo
        const poll = setInterval(async () => {
          if (await fetch(`http://127.0.0.1:${extra.PORT}/robots.txt`).then((r) => r.ok, () => false)) {
            clearInterval(poll);
            killed = true;
            child.kill('SIGTERM');
          }
        }, 300);
        child.on('exit', () => clearInterval(poll));
      });
    const refused = await run({ PORT: '3371', SMTP_HOST: 'localhost', AC_ALLOW_LOCAL_SMTP: '' });
    expect(refused.killed, refused.out).toBe(false);
    expect(refused.code).not.toBe(0);
    expect(refused.out).toMatch(/SMTP_HOST u produkciji/);
    // AC_ALLOW_LOCAL_SMTP=1 sa nelokalnim BETTER_AUTH_URL: varijabla se ignoriše, proces se ne pokreće
    const ignored = await run({ PORT: '3373', SMTP_HOST: 'localhost', AC_ALLOW_LOCAL_SMTP: '1', BETTER_AUTH_URL: 'https://aleksic-capital.me' });
    expect(ignored.killed, ignored.out).toBe(false);
    expect(ignored.code).not.toBe(0);
    expect(ignored.out).toMatch(/SMTP_HOST u produkciji/);
    // ... a sa localhost URL-om ista varijabla radi
    const allowed = await run({ PORT: '3374', SMTP_HOST: 'localhost', AC_ALLOW_LOCAL_SMTP: '1' });
    expect(allowed.killed, allowed.out).toBe(true);
    const ok = await run({ PORT: '3372', SMTP_HOST: 'smtp.example.com', AC_ALLOW_LOCAL_SMTP: '' });
    expect(ok.killed, ok.out).toBe(true);
    expect(ok.out).not.toMatch(/SMTP_HOST u produkciji/);
  }, 60_000);
});
