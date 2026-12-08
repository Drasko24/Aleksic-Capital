// Faza 7: reset lozinke (kratkotrajan, jednokratan, 256-bitni token, ne otkriva postojanje emaila, opoziv svih sesija),
// promjena lozinke (opoziv svih sesija) i politika lozinki (HIBP) kroz vlastiti tok.
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEST_SECRET } from '../helpers/next-server';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, signIn, STRONG } from '../helpers/auth-env';
import { testUrls } from '../db/guard';

const env = connect();
process.env.DATABASE_URL = testUrls().app;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
process.env.BETTER_AUTH_URL = 'http://localhost:3999';
process.env.HIBP_ENABLED = 'false';

const team = await import('@/lib/server/team');
const h = makeAuth(env);
const ORIGIN = 'http://localhost:3999';
const NEW = 'Nova-Obala-5528-planina';
const PW = { hibpEnabled: false } as const;
const deps = { password: PW, origin: ORIGIN };

beforeAll(() => cleanTestData(env));
afterAll(async () => {
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const resets = (userId: string) => env.owner`SELECT * FROM password_reset WHERE user_id = ${userId} ORDER BY created_at`;
const sessionCount = async (userId: string) => (await env.owner`SELECT 1 FROM session WHERE user_id = ${userId}`).length;

async function request(email: string): Promise<{ mails: { to: string; text: string }[]; token: string | null }> {
  const mails: { to: string; text: string }[] = [];
  await team.requestPasswordReset(env.db, email, { origin: ORIGIN, send: async (to, _s, text) => void mails.push({ to, text }) });
  return { mails, token: mails[0] ? (/#t=([A-Za-z0-9_-]{43})/.exec(mails[0].text)?.[1] ?? null) : null };
}
const complete = (token: string, newPassword = NEW, d: Parameters<typeof team.completePasswordReset>[2] = { password: PW }) => team.completePasswordReset(env.db, { token, newPassword }, d);

describe('zahtjev za reset', () => {
  it('postojeći nalog: apsolutni link iz BETTER_AUTH_URL sa tokenom u fragmentu; u bazi samo SHA-256, rok 30 min', async () => {
    const u = await makeUser(h.auth, 'rs-a', 'admin');
    const { mails, token } = await request(emailOf('rs-a'));
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toContain(`${ORIGIN}/reset-lozinke#t=${token}`);
    expect(Buffer.from(token!, 'base64url')).toHaveLength(32);
    const [row] = await resets(u.id);
    expect(row!.token_hash).toBe(sha(token!));
    expect(JSON.stringify(row)).not.toContain(token!);
    expect(Math.abs(new Date(row!.expires_at).getTime() - new Date(row!.created_at).getTime() - 30 * 60_000)).toBeLessThan(5000);
  });

  it('nepostojeći email: nema mejla ni reda u bazi, funkcija se završava bez greške (isti ishod kao za postojeći)', async () => {
    const before = (await env.owner`SELECT count(*)::int AS n FROM password_reset`)[0]!.n;
    const r = await request(emailOf('rs-nepostoji'));
    expect(r.mails).toHaveLength(0);
    expect((await env.owner`SELECT count(*)::int AS n FROM password_reset`)[0]!.n).toBe(before);
  });

  it('deaktiviran nalog ne dobija link; novi zahtjev poništava prethodni token', async () => {
    const banned = await makeUser(h.auth, 'rs-banned', 'admin');
    await env.owner`UPDATE "user" SET banned = true WHERE id = ${banned.id}`;
    expect((await request(emailOf('rs-banned'))).mails).toHaveLength(0);

    const u = await makeUser(h.auth, 'rs-two', 'admin');
    const first = await request(emailOf('rs-two'));
    const second = await request(emailOf('rs-two'));
    expect(await complete(first.token!)).toEqual({ ok: false, reason: 'invalid' });
    expect(await complete(second.token!)).toEqual({ ok: true });
    expect((await resets(u.id)).every((r) => r.used_at !== null)).toBe(true);
  });

  it('pad slanja: ne baca (aplikacija ne pada), log bez adrese i tokena', async () => {
    await makeUser(h.auth, 'rs-smtp', 'admin');
    const logged: string[] = [];
    const orig = console.error;
    console.error = (...a: unknown[]) => void logged.push(JSON.stringify(a));
    try {
      await team.requestPasswordReset(env.db, emailOf('rs-smtp'), { origin: ORIGIN, send: async (to) => { throw Object.assign(new Error(`550 ${to} odbijen`), { code: 'EENVELOPE' }); } });
    } finally {
      console.error = orig;
    }
    const out = logged.join('\n');
    expect(out).toContain('EENVELOPE');
    expect(out).not.toContain('p4test');
    expect(out).not.toMatch(/[A-Za-z0-9_-]{43}/);
  });
});

describe('izvršenje reseta', () => {
  it('postavlja novu lozinku, odjavljuje SVE sesije, token je jednokratan, audit bez tajni', async () => {
    const u = await makeUser(h.auth, 'rs-b', 'admin');
    const a = await signIn(h, emailOf('rs-b'), STRONG);
    const b = await signIn(h, emailOf('rs-b'), STRONG);
    const { token } = await request(emailOf('rs-b'));
    expect(await complete(token!)).toEqual({ ok: true });
    expect(await h.auth.api.getSession({ headers: a.headers })).toBeNull();
    expect(await h.auth.api.getSession({ headers: b.headers })).toBeNull();
    expect(await sessionCount(u.id)).toBe(0);
    expect((await signIn(h, emailOf('rs-b'), STRONG)).res.status).toBe(401);
    expect((await signIn(h, emailOf('rs-b'), NEW)).res.status).toBe(200);
    expect(await complete(token!, 'Treca-Obala-8841-more')).toEqual({ ok: false, reason: 'invalid' });
    expect((await signIn(h, emailOf('rs-b'), NEW)).res.status).toBe(200); // druga lozinka nije postavljena
    const audits = JSON.stringify(await env.owner`SELECT * FROM audit_log WHERE entity_id = ${u.id} AND action LIKE 'auth.password.reset%'`);
    expect(audits).toContain('auth.password.reset');
    for (const s of [token!, NEW, emailOf('rs-b')]) expect(audits).not.toContain(s);
  });

  it('konkurentno: 8 paralelnih zahtjeva sa istim tokenom, tačno jedan uspijeva i konačna lozinka je jedna od poslatih', async () => {
    await makeUser(h.auth, 'rs-race', 'admin');
    const { token } = await request(emailOf('rs-race'));
    const pws = Array.from({ length: 8 }, (_, i) => `Trka-Obala-${5000 + i}-zvijezda`);
    const results = await Promise.all(pws.map((p) => complete(token!, p)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.reason === 'invalid')).toHaveLength(7);
    const winner = pws[results.findIndex((r) => r.ok)]!;
    expect((await signIn(h, emailOf('rs-race'), winner)).res.status).toBe(200);
    for (const p of pws.filter((x) => x !== winner)) expect((await signIn(h, emailOf('rs-race'), p, freshIp())).res.status).toBe(401);
  });

  it('istekao token (30 min) je odbijen; 29 min još važi', async () => {
    const u = await makeUser(h.auth, 'rs-exp', 'admin');
    const { token } = await request(emailOf('rs-exp'));
    await env.owner`UPDATE password_reset SET expires_at = now() - interval '1 second' WHERE user_id = ${u.id}`;
    expect(await complete(token!)).toEqual({ ok: false, reason: 'invalid' });
    await env.owner`UPDATE password_reset SET expires_at = now() + interval '1 minute' WHERE user_id = ${u.id}`;
    expect(await complete(token!)).toEqual({ ok: true });
  });

  it('nepoznat token, pogrešan oblik i deaktiviran korisnik: isti ishod', async () => {
    expect(await complete('A'.repeat(43))).toEqual({ ok: false, reason: 'invalid' });
    expect(await complete('')).toEqual({ ok: false, reason: 'invalid' });
    const u = await makeUser(h.auth, 'rs-ban2', 'admin');
    const { token } = await request(emailOf('rs-ban2'));
    await env.owner`UPDATE "user" SET banned = true WHERE id = ${u.id}`;
    expect(await complete(token!)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('politika lozinki ostaje: kratka, uobičajena, sa emailom i HIBP (pwned/nedostupan) odbijaju, token ostaje neiskorišćen', async () => {
    const u = await makeUser(h.auth, 'rs-pol', 'admin');
    const { token } = await request(emailOf('rs-pol'));
    for (const bad of ['kratka', 'password123', `${emailOf('rs-pol')}-xx`]) {
      expect(await complete(token!, bad), bad).toMatchObject({ ok: false, reason: 'password' });
    }
    const sha1 = createHash('sha1').update(NEW).digest('hex').toUpperCase();
    expect(await complete(token!, NEW, { password: { hibpEnabled: true, fetchImpl: (async () => new Response(`${sha1.slice(5)}:3\r\n`)) as never } })).toMatchObject({ ok: false, reason: 'password' });
    expect(await complete(token!, NEW, { password: { hibpEnabled: true, fetchImpl: (async () => Promise.reject(new Error('mreža'))) as never } })).toMatchObject({ ok: false, reason: 'password' });
    expect((await resets(u.id))[0]!.used_at).toBeNull();
    expect(await complete(token!)).toEqual({ ok: true });
  });

  it('atomičnost: pad pri upisu lozinke poništava iskorišćavanje tokena i brisanje sesija', async () => {
    const u = await makeUser(h.auth, 'rs-atom', 'admin');
    const s = await signIn(h, emailOf('rs-atom'), STRONG);
    const { token } = await request(emailOf('rs-atom'));
    const broken = {
      password: PW,
      contextFor: async (tx: unknown) => {
        const ctx = await (await import('@/lib/server/auth')).createAuthForDb(tx as never).$context;
        const real = ctx.internalAdapter.updatePassword;
        ctx.internalAdapter.updatePassword = (async () => {
          throw new Error('prekid');
        }) as typeof real;
        return ctx;
      },
    };
    await expect(complete(token!, NEW, broken)).rejects.toThrow();
    expect((await resets(u.id))[0]!.used_at).toBeNull();
    expect(await h.auth.api.getSession({ headers: s.headers })).toBeTruthy();
    expect(await complete(token!)).toEqual({ ok: true });
  });
});

describe('promjena lozinke (Better Auth /change-password)', () => {
  it('opoziva SVE postojeće sesije, uključujući onu sa koje je promjena (nova sesija se izdaje u odgovoru)', async () => {
    const u = await makeUser(h.auth, 'ch-a', 'admin');
    const a = await signIn(h, emailOf('ch-a'), STRONG);
    const b = await signIn(h, emailOf('ch-a'), STRONG);
    const res = await h.auth.handler(
      new Request(`${h.baseURL}/api/auth/change-password`, {
        method: 'POST',
        headers: { cookie: a.cookie, 'content-type': 'application/json', origin: h.baseURL, 'x-ac-client-ip': freshIp() },
        body: JSON.stringify({ currentPassword: STRONG, newPassword: NEW }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await h.auth.api.getSession({ headers: b.headers })).toBeNull();
    expect(await h.auth.api.getSession({ headers: a.headers })).toBeNull(); // stari token ne važi
    const fresh = res.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
    expect(await h.auth.api.getSession({ headers: new Headers({ cookie: fresh }) })).toBeTruthy();
    expect(await sessionCount(u.id)).toBe(1);
  });
});
