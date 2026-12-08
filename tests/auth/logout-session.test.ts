// Odjava: briše red sesije u bazi, a stari kolačić poslije toga daje neprijavljen pristup /admin
// (getStaff() === null; requireAdmin() na toj osnovi preusmjerava na /prijava).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEST_SECRET } from '../helpers/next-server';
import { cleanTestData, connect, emailOf, makeAuth, makeUser, signIn, STRONG } from '../helpers/auth-env';
import { testUrls } from '../db/guard';

const env = connect();
process.env.DATABASE_URL = testUrls().app;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
process.env.BETTER_AUTH_URL = 'http://localhost:3999';
process.env.HIBP_ENABLED = 'false';
const { getStaff } = await import('@/lib/server/authz');
const h = makeAuth(env);

beforeAll(() => cleanTestData(env));
afterAll(async () => {
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

describe('odjava', () => {
  it('briše red sesije; stari kolačić više ne daje pristup, a druga sesija istog naloga ostaje', async () => {
    const u = await makeUser(h.auth, 'logout-row', 'admin');
    const a = await signIn(h, emailOf('logout-row'), STRONG);
    const b = await signIn(h, emailOf('logout-row'), STRONG);
    const count = async () => (await env.owner`SELECT count(*)::int AS n FROM session WHERE user_id = ${u.id}`)[0]!.n as number;
    expect(await count()).toBe(2);
    expect(await getStaff(a.headers)).toMatchObject({ id: u.id });

    await h.auth.api.signOut({ headers: a.headers }); // isti poziv kao signOutAction u src/app/admin/actions.ts

    expect(await count()).toBe(1);
    expect(await getStaff(a.headers)).toBeNull(); // stari kolačić: gost
    expect(await h.auth.api.getSession({ headers: a.headers })).toBeNull();
    expect(await getStaff(b.headers)).toMatchObject({ id: u.id }); // druga sesija nije dirana
    const rows = await env.owner`SELECT 1 FROM audit_log WHERE action = 'auth.logout' AND entity_id = ${u.id}`;
    expect(rows.length).toBeGreaterThan(0);
  });
});
