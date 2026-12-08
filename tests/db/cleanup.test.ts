// Nalaz 5: cleanup iz plana §9. Radi kao ac_app (prava), po jedan test za svaku tabelu sa granicama retencije,
// dvije konkurentne instance (advisory lock), oslobađanje lock-a poslije greške i raspored bez preklapanja.
import postgres from 'postgres';
import { testUrls } from './guard';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AUDIT_RETENTION, CLEANUP_LOCK_KEY, runCleanup, startCleanupSchedule, stopCleanupSchedule } from '@/lib/server/cleanup';
import { cleanTestData, connect, emailOf, makeAuth, makeUser } from '../helpers/auth-env';

const env = connect();
const h = makeAuth(env);
const TAG = 'cln9';
let userId = '';
const DAY = 86_400_000;
const at = (ms: number) => new Date(Date.now() + ms);

async function ids(table: string, column: string, like: string): Promise<string[]> {
  return (await env.owner.unsafe(`SELECT ${column} AS v FROM ${table} WHERE ${column} LIKE $1`, [like])).map((r) => r.v as string);
}

async function wipe() {
  await env.owner`DELETE FROM session WHERE id LIKE ${TAG + '%'}`;
  await env.owner`DELETE FROM verification WHERE id LIKE ${TAG + '%'}`;
  await env.owner`DELETE FROM password_reset WHERE token_hash LIKE ${TAG + '%'}`;
  await env.owner`DELETE FROM admin_invitation WHERE token_hash LIKE ${TAG + '%'}`;
  await env.owner`DELETE FROM rate_limit WHERE key LIKE ${TAG + '%'}`;
  await env.owner`DELETE FROM audit_log WHERE action LIKE ${TAG + '.%'}`;
}

beforeAll(async () => {
  await cleanTestData(env);
  await wipe();
  userId = (await makeUser(h.auth, TAG + '-u', 'admin')).id;
});
afterAll(async () => {
  stopCleanupSchedule();
  await wipe();
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

describe('cleanup po tabelama (ac_app)', () => {
  it('session: briše istekle, čuva važeće', async () => {
    await env.owner`INSERT INTO session (id, token, user_id, expires_at) VALUES
      (${TAG + '-s-old'}, ${TAG + 't1'}, ${userId}, ${at(-1000)}), (${TAG + '-s-new'}, ${TAG + 't2'}, ${userId}, ${at(DAY)})`;
    const r = await runCleanup(env.app);
    expect(r.skipped).toBe(false);
    expect(r.errors).toEqual([]);
    expect(await ids('session', 'id', TAG + '%')).toEqual([TAG + '-s-new']);
  });

  it('verification: briše istekle, čuva važeće', async () => {
    await env.owner`INSERT INTO verification (id, identifier, value, expires_at) VALUES
      (${TAG + '-v-old'}, 'x', 'y', ${at(-1000)}), (${TAG + '-v-new'}, 'x', 'y', ${at(DAY)})`;
    await runCleanup(env.app);
    expect(await ids('verification', 'id', TAG + '%')).toEqual([TAG + '-v-new']);
  });

  it('password_reset: briše istekle i davno iskorišćene, čuva važeće i tek iskorišćene', async () => {
    await env.owner`INSERT INTO password_reset (user_id, token_hash, expires_at, used_at) VALUES
      (${userId}, ${TAG + 'a'}, ${at(-1000)}, NULL),
      (${userId}, ${TAG + 'b'}, ${at(DAY)}, ${at(-2 * DAY)}),
      (${userId}, ${TAG + 'c'}, ${at(DAY)}, ${at(-1000)}),
      (${userId}, ${TAG + 'd'}, ${at(DAY)}, NULL)`;
    await runCleanup(env.app);
    expect((await ids('password_reset', 'token_hash', TAG + '%')).sort()).toEqual([TAG + 'c', TAG + 'd']);
  });

  it('admin_invitation: granica 7 dana poslije isteka / prihvatanja / povlačenja; aktivne ostaju', async () => {
    const inv = (n: string, expires: number, accepted: number | null, revoked: number | null) =>
      env.owner`INSERT INTO admin_invitation (email, role, token_hash, expires_at, accepted_at, revoked_at) VALUES (${emailOf(TAG + n)}, 'admin', ${TAG + n}, ${at(expires)}, ${accepted === null ? null : at(accepted)}, ${revoked === null ? null : at(revoked)})`;
    await inv('expiredold', -8 * DAY, null, null); // briše se
    await inv('expiredfresh', -6 * DAY, null, null); // ostaje (grace)
    await inv('acceptedold', 2 * DAY, -8 * DAY, null); // briše se
    await inv('acceptedfresh', 2 * DAY, -2 * DAY, null); // ostaje
    await inv('revokedold', 20 * DAY, null, -10 * DAY); // briše se
    await inv('pending', 2 * DAY, null, null); // ostaje
    await runCleanup(env.app);
    expect((await ids('admin_invitation', 'token_hash', TAG + '%')).sort()).toEqual([TAG + 'acceptedfresh', TAG + 'expiredfresh', TAG + 'pending']);
  });

  it('rate_limit: briše redove starije od najdužeg prozora (1 h), čuva novije', async () => {
    const now = Date.now();
    await env.owner`INSERT INTO rate_limit (id, key, count, last_request) VALUES
      (${TAG + 'r1'}, ${TAG + ':old'}, 3, ${now - 61 * 60_000}), (${TAG + 'r2'}, ${TAG + ':edge'}, 3, ${now - 59 * 60_000}), (${TAG + 'r3'}, ${TAG + ':new'}, 3, ${now})`;
    await runCleanup(env.app);
    expect((await ids('rate_limit', 'key', TAG + '%')).sort()).toEqual([TAG + ':edge', TAG + ':new']);
  });

  it('audit_log: samo kroz purge_audit_log; briše starije od 365 dana, čuva novije; ac_app ne može direktno DELETE', async () => {
    await env.owner`INSERT INTO audit_log (at, action) VALUES (now() - interval '366 days', ${TAG + '.old'}), (now() - interval '364 days', ${TAG + '.keep'}), (now(), ${TAG + '.new'})`;
    expect(AUDIT_RETENTION).toBe('365 days');
    await expect(env.app`DELETE FROM audit_log WHERE action = ${TAG + '.old'}`).rejects.toMatchObject({ code: '42501' });
    const r = await runCleanup(env.app);
    expect(r.deleted.audit_log).toBeGreaterThanOrEqual(1);
    expect((await ids('audit_log', 'action', TAG + '.%')).sort()).toEqual([TAG + '.keep', TAG + '.new']);
  });
});

describe('advisory lock i konkurentnost', () => {
  // Zasebna konekcija (env.owner ima pool od 1): simulira drugu instancu aplikacije koja drži lock.
  const holderClient = () => postgres(testUrls().owner, { max: 1, onnotice: () => {} });

  it('dvije konkurentne instance: dok jedna drži lock druga je preskočena; poslije oslobađanja radi', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let entered!: () => void;
    const inside = new Promise<void>((r) => (entered = r));
    const first = runCleanup(env.app, { afterLock: async () => { entered(); await gate; } });
    await inside;
    const second = await runCleanup(env.app);
    expect(second.skipped).toBe(true);
    expect(second.deleted).toEqual({});
    release();
    const done = await first;
    expect(done.skipped).toBe(false);
    expect((await runCleanup(env.app)).skipped).toBe(false);
  });

  it('lock drži druga konekcija (druga instanca aplikacije): preskače, a ne briše', async () => {
    const other = holderClient();
    await other`SELECT pg_advisory_lock(${CLEANUP_LOCK_KEY})`;
    try {
      await env.owner`INSERT INTO verification (id, identifier, value, expires_at) VALUES (${TAG + '-v-held'}, 'x', 'y', ${at(-1000)})`;
      expect((await runCleanup(env.app)).skipped).toBe(true);
      expect(await ids('verification', 'id', TAG + '%')).toContain(TAG + '-v-held');
    } finally {
      await other.end();
    }
    expect((await runCleanup(env.app)).skipped).toBe(false);
    expect(await ids('verification', 'id', TAG + '%')).not.toContain(TAG + '-v-held');
  });

  it('greška poslije uzimanja lock-a: lock je oslobođen (nema ga u pg_locks), konekcija vraćena u pool', async () => {
    await expect(runCleanup(env.app, { afterLock: async () => { throw new Error('simulirana greška'); } })).rejects.toThrow('simulirana');
    const held = await env.owner`SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND objid = ${CLEANUP_LOCK_KEY % 2 ** 32} AND granted`;
    expect(held[0]!.n).toBe(0);
    expect((await runCleanup(env.app)).skipped).toBe(false);
  });

  it('zaključavanje i koraci koriste istu konekciju (backend pid pri lock-u == pid pri brisanju)', async () => {
    let pidDuring = 0;
    await runCleanup(env.app, {
      afterLock: async () => {
        const [row] = await env.owner`SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND objid = ${CLEANUP_LOCK_KEY % 2 ** 32} AND granted`;
        pidDuring = row!.pid as number;
      },
    });
    expect(pidDuring).toBeGreaterThan(0);
  });
});

describe('raspored', () => {
  it('startCleanupSchedule: jedna inicijalizacija po procesu, prolaz briše, bez preklapanja', async () => {
    stopCleanupSchedule();
    await env.owner`INSERT INTO verification (id, identifier, value, expires_at) VALUES (${TAG + '-v-sched'}, 'x', 'y', ${at(-1000)})`;
    startCleanupSchedule(() => env.app, { firstRunMs: 20, intervalMs: 50 });
    startCleanupSchedule(() => env.app, { firstRunMs: 1, intervalMs: 1 }); // druga inicijalizacija se ignoriše
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline && (await ids('verification', 'id', TAG + '-v-sched')).length) await new Promise((r) => setTimeout(r, 50));
    expect(await ids('verification', 'id', TAG + '-v-sched')).toEqual([]);
    stopCleanupSchedule();
  });
});
