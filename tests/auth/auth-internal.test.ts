// Faza 4: interni API Better Auth-a (zakucan 1.7.28) i kreiranje naloga: ugovor, atomičnost, uloga nikad iz ulaza.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CreateUserError, createCredentialUser, deactivateUser, revokeUserSessions } from '@/lib/server/auth-internal';
import { cleanTestData, connect, emailOf, makeAuth, makeUser, signIn, STRONG } from '../helpers/auth-env';
import { testUrls } from '../db/guard';

const env = connect(); // guard se izvršava dok DATABASE_URL još nije test baza
process.env.DATABASE_URL = testUrls().app; // deactivateUser() audituje kroz procesni getDb()
const h = makeAuth(env);
let ctx: Awaited<typeof h.auth.$context>;

beforeAll(async () => {
  await cleanTestData(env);
  ctx = await h.auth.$context;
});
afterAll(async () => {
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

describe('ugovor internog API-ja (pada ako se API promijeni)', () => {
  it('zakucana verzija je tačno 1.7.28', async () => {
    const read = (f: string) => JSON.parse(readFileSync(f, 'utf8')) as { version?: string; dependencies?: Record<string, string> };
    expect(read('package.json').dependencies?.['better-auth']).toBe('1.7.28');
    expect(read('node_modules/better-auth/package.json').version).toBe('1.7.28');
  });

  it('postoje funkcije koje auth-internal.ts koristi, sa očekivanom arnošću', () => {
    const a = ctx.internalAdapter as unknown as Record<string, (...x: unknown[]) => unknown>;
    for (const name of ['createUser', 'linkAccount', 'deleteUser', 'deleteUserSessions', 'deleteSession', 'updateUser', 'findUserByEmail']) {
      expect(typeof a[name], name).toBe('function');
    }
    expect(typeof ctx.password.hash).toBe('function');
    expect(typeof ctx.password.verify).toBe('function');
  });

  it('putanja createUser + linkAccount + password.hash daje nalog sa kojim je prijava moguća (kraj-na-kraj)', async () => {
    const hash = await ctx.password.hash(STRONG);
    expect(hash).not.toContain(STRONG);
    expect(await ctx.password.verify({ hash, password: STRONG })).toBe(true);
    expect(await ctx.password.verify({ hash, password: STRONG + 'x' })).toBe(false);
    await makeUser(h.auth, 'e2e', 'admin');
    const { res } = await signIn(h, emailOf('e2e'), STRONG);
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie().join(';')).toContain('ac.session_token=');
  });

  it('createUser vraća red sa ulogom iz serverskog koda, a account ima samo heš', async () => {
    const u = await makeUser(h.auth, 'roletest', 'owner');
    const [row] = await env.owner`SELECT role, banned, email_verified FROM "user" WHERE id = ${u.id}`;
    expect(row).toMatchObject({ role: 'owner', banned: false });
    const [acc] = await env.owner`SELECT provider_id, account_id, password FROM account WHERE user_id = ${u.id}`;
    expect(acc!.provider_id).toBe('credential');
    expect(acc!.password).not.toContain(STRONG);
  });
});

describe('kreiranje korisnika i credential naloga je atomično', () => {
  it('pad drugog koraka (linkAccount) briše korisnika: ništa ne ostaje', async () => {
    const broken = {
      ...ctx,
      internalAdapter: new Proxy(ctx.internalAdapter, {
        get: (t, p) => (p === 'linkAccount' ? async () => { throw new Error('simulirani pad'); } : (t as never)[p as never]),
      }),
    } as typeof ctx;
    await expect(createCredentialUser({ email: emailOf('atomic'), name: 'A', role: 'admin', password: STRONG }, { ctx: broken, password: { hibpEnabled: false } })).rejects.toMatchObject({
      name: 'CreateUserError',
      code: 'failed',
    });
    expect(await env.owner`SELECT 1 FROM "user" WHERE email = ${emailOf('atomic')}`).toHaveLength(0);
    expect(await env.owner`SELECT 1 FROM account WHERE account_id NOT IN (SELECT id FROM "user")`).toHaveLength(0);
    // poslije neuspjeha isti email se može normalno kreirati
    await expect(makeUser(h.auth, 'atomic', 'admin')).resolves.toBeTruthy();
  });

  it('pad i kompenzacije (deleteUser) je prijavljen sa jasnom porukom o ručnom čišćenju', async () => {
    const broken = {
      ...ctx,
      internalAdapter: new Proxy(ctx.internalAdapter, {
        get: (t, p) =>
          p === 'linkAccount' || p === 'deleteUser' ? async () => { throw new Error('pad'); } : (t as never)[p as never],
      }),
    } as typeof ctx;
    const err = await createCredentialUser({ email: emailOf('atomic2'), name: 'A', role: 'admin', password: STRONG }, { ctx: broken, password: { hibpEnabled: false } }).catch((e) => e as CreateUserError);
    expect(err).toBeInstanceOf(CreateUserError);
    expect((err as CreateUserError).message).toMatch(/ručno/);
    await env.owner`DELETE FROM "user" WHERE email = ${emailOf('atomic2')}`;
  });

  it('odbija duplikat, neispravan email, nepoznatu ulogu i slabu lozinku bez ostataka', async () => {
    await makeUser(h.auth, 'dup', 'admin');
    const dep = { ctx, password: { hibpEnabled: false } };
    await expect(createCredentialUser({ email: emailOf('DUP').toUpperCase(), name: 'x', role: 'admin', password: STRONG }, dep)).rejects.toMatchObject({ code: 'email_taken' });
    await expect(createCredentialUser({ email: 'nije-email', name: 'x', role: 'admin', password: STRONG }, dep)).rejects.toMatchObject({ code: 'invalid_email' });
    await expect(createCredentialUser({ email: emailOf('r'), name: 'x', role: 'superuser' as never, password: STRONG }, dep)).rejects.toMatchObject({ code: 'failed' });
    await expect(createCredentialUser({ email: emailOf('weak'), name: 'x', role: 'admin', password: 'kratka' }, dep)).rejects.toMatchObject({ code: 'password' });
    expect(await env.owner`SELECT 1 FROM "user" WHERE email IN (${emailOf('r')}, ${emailOf('weak')})`).toHaveLength(0);
  });
});

describe('disableSignUp i uloga nikad iz ulaza', () => {
  it('javna registracija je odbijena i ne kreira korisnika (HTTP handler i server API)', async () => {
    const res = await h.auth.handler(
      new Request(`${h.baseURL}/api/auth/sign-up/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: h.baseURL, 'x-ac-client-ip': '10.9.9.9' },
        body: JSON.stringify({ email: emailOf('signup'), password: STRONG, name: 'x', role: 'owner' }),
      }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    await expect(h.auth.api.signUpEmail({ body: { email: emailOf('signup2'), password: STRONG, name: 'x' } })).rejects.toBeTruthy();
    expect(await env.owner`SELECT 1 FROM "user" WHERE email IN (${emailOf('signup')}, ${emailOf('signup2')})`).toHaveLength(0);
  });

  it('admin ne može sebi dati ulogu ni skinuti ban kroz update-user (role/banned su input:false)', async () => {
    const u = await makeUser(h.auth, 'selfpromote', 'admin');
    const { headers, res } = await signIn(h, emailOf('selfpromote'), STRONG);
    expect(res.status).toBe(200);
    const upd = await h.auth.handler(
      new Request(`${h.baseURL}/api/auth/update-user`, {
        method: 'POST',
        headers: { ...Object.fromEntries(headers), 'content-type': 'application/json', 'x-ac-client-ip': '10.9.9.8' },
        body: JSON.stringify({ name: 'Novo ime', role: 'owner', banned: true }),
      }),
    );
    const [row] = await env.owner`SELECT role, banned, name FROM "user" WHERE id = ${u.id}`;
    expect(row!.role).toBe('admin'); // bez obzira na ishod zahtjeva
    expect(row!.banned).toBe(false);
    expect(upd.status === 200 ? row!.name : 'selfpromote').toMatch(/Novo ime|selfpromote/);
  });
});

describe('opoziv sesija', () => {
  it('revokeUserSessions i deactivateUser brišu sesije; deaktivirani se ne može prijaviti', async () => {
    const u = await makeUser(h.auth, 'revoke', 'admin');
    await signIn(h, emailOf('revoke'), STRONG);
    await signIn(h, emailOf('revoke'), STRONG);
    expect(await env.owner`SELECT 1 FROM session WHERE user_id = ${u.id}`).toHaveLength(2);
    await revokeUserSessions(u.id, { ctx });
    expect(await env.owner`SELECT 1 FROM session WHERE user_id = ${u.id}`).toHaveLength(0);

    await signIn(h, emailOf('revoke'), STRONG);
    await deactivateUser(u.id, null, { ctx });
    expect(await env.owner`SELECT 1 FROM session WHERE user_id = ${u.id}`).toHaveLength(0);
    const [row] = await env.owner`SELECT banned FROM "user" WHERE id = ${u.id}`;
    expect(row!.banned).toBe(true);
    const again = await signIn(h, emailOf('revoke'), STRONG);
    expect(again.res.status).toBe(403);
    expect(await env.owner`SELECT 1 FROM session WHERE user_id = ${u.id}`).toHaveLength(0);
  });
});
