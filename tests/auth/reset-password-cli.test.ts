// create-owner --reset-password: bez TTY-a se odbija; resetPasswordByEmail postavlja lozinku, briše SVE sesije
// naloga i piše audit bez lozinke.
import { spawnSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEST_SECRET } from '../helpers/next-server';
import { cleanTestData, connect, emailOf, makeAuth, makeUser, signIn, STRONG } from '../helpers/auth-env';
import { testUrls } from '../db/guard';

const env = connect();
process.env.DATABASE_URL = testUrls().app;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
process.env.BETTER_AUTH_URL = 'http://localhost:3999';
process.env.HIBP_ENABLED = 'false';
const { resetPasswordByEmail } = await import('@/lib/server/auth-internal');
const h = makeAuth(env);
const NEW = 'Nova-Obala-8842-planina';

beforeAll(() => cleanTestData(env));
afterAll(async () => {
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

describe('create-owner --reset-password', () => {
  it('bez TTY-a: izlaz 2, lozinka se ne mijenja', () => {
    const r = spawnSync(process.execPath, ['--conditions=react-server', '--import', 'tsx', 'scripts/create-owner.ts', '--reset-password'], {
      input: `${emailOf('cli-none')}\n${NEW}\n${NEW}\n`,
      encoding: 'utf8',
    });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/TTY/);
    expect(r.stdout + r.stderr).not.toContain(NEW);
  });

  it('nova lozinka važi, stara ne, sve sesije obrisane, audit bez lozinke', async () => {
    const u = await makeUser(h.auth, 'cli-reset', 'owner');
    await signIn(h, emailOf('cli-reset'), STRONG);
    await signIn(h, emailOf('cli-reset'), STRONG);
    const r = await resetPasswordByEmail(emailOf('cli-reset'), NEW);
    expect(r).toEqual({ ok: true, userId: u.id });
    expect((await env.owner`SELECT count(*)::int AS n FROM session WHERE user_id = ${u.id}`)[0]!.n).toBe(0);
    expect((await signIn(h, emailOf('cli-reset'), NEW)).res.status).toBe(200);
    expect((await signIn(h, emailOf('cli-reset'), STRONG)).res.status).toBe(401);
    const rows = await env.owner`SELECT actor_id, details::text AS d FROM audit_log WHERE action = 'auth.password.reset' AND entity_id = ${u.id}`;
    expect(rows.length).toBe(1);
    expect(rows[0]!.actor_id).toBeNull();
    expect(rows[0]!.d).toContain('cli');
    expect(rows[0]!.d).not.toContain(NEW);
  });

  it('nepoznat email i slaba lozinka: ništa se ne mijenja', async () => {
    await makeUser(h.auth, 'cli-weak', 'admin');
    expect(await resetPasswordByEmail(emailOf('cli-nobody'), NEW)).toMatchObject({ ok: false, reason: 'not_found' });
    expect(await resetPasswordByEmail(emailOf('cli-weak'), 'kratka')).toMatchObject({ ok: false, reason: 'password' });
    expect((await signIn(h, emailOf('cli-weak'), STRONG)).res.status).toBe(200);
  });
});
