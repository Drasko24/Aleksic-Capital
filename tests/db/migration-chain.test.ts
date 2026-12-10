// Faza 8: kompletan migration chain na PRAZNOJ bazi i upgrade sa prethodne šeme (stanje poslije 0002, sa podacima), na
// privremenim bazama `aleksic_capital_chain_test` / `aleksic_capital_upg_test` koje test pravi i briše kao superuser kroz
// `docker exec` u dev Postgres kontejneru (ac_owner nema CREATEDB). Provjerava: 0002/0003, zaostale tabele, idempotentan seed,
// efektivne PUBLIC grantove, runtime DDL zabranu i zaštitu audit_log-a. Nikad ne dira dev/test/e2e baze.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/db/schema';
import { seedDemo } from '@/data/seed-demo';
import { testUrls, withDatabase } from './guard';

const CONTAINER = 'aleksic-capital-dev-db-1';
const FRESH = 'aleksic_capital_chain_test';
const UPG = 'aleksic_capital_upg_test';
const urls = testUrls();
const opts = { max: 1, connect_timeout: 5, onnotice: () => {} };
const url = (base: string, db: string) => withDatabase(base, db);

const admin = (db: string, sql: string) => execFileSync('docker', ['exec', '-i', CONTAINER, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'ac_admin', '-d', db, '-At'], { input: sql }).toString();

/** Isto što scripts/db/init-roles.sh radi za svaku aplikacionu bazu. */
function createDb(name: string) {
  admin('postgres', `DROP DATABASE IF EXISTS ${name} WITH (FORCE); CREATE DATABASE ${name} OWNER ac_owner;
    REVOKE ALL ON DATABASE ${name} FROM PUBLIC; GRANT CONNECT ON DATABASE ${name} TO ac_owner, ac_app;`);
  admin(name, `REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO ac_app;
    ALTER DEFAULT PRIVILEGES FOR ROLE ac_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ac_app;
    ALTER DEFAULT PRIVILEGES FOR ROLE ac_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ac_app;
    ALTER DEFAULT PRIVILEGES FOR ROLE ac_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;`);
}
const dropDb = (name: string) => admin('postgres', `DROP DATABASE IF EXISTS ${name} WITH (FORCE);`);

function migrate(db: string, folder = './drizzle') {
  const r = spawnSync(process.execPath, ['scripts/migrate.mjs', folder], { env: { ...process.env, MIGRATE_DATABASE_URL: url(urls.owner, db) }, encoding: 'utf8' });
  return { code: r.status, out: (r.stdout ?? '') + (r.stderr ?? '').replace(/postgres:\/\/\S+/g, '[url]') };
}

const EXPECTED_TABLES = ['account', 'admin_invitation', 'audit_log', 'password_reset', 'property', 'property_image', 'rate_limit', 'session', 'user', 'verification'];
let partial: string;
const clients: ReturnType<typeof postgres>[] = [];
const conn = (base: string, db: string) => clients[clients.push(postgres(url(base, db), opts)) - 1]!;

beforeAll(() => {
  createDb(FRESH);
  createDb(UPG);
  // folder sa journalom samo do 0002 (stanje prije faze-7 ispravke)
  partial = mkdtempSync(path.join(tmpdir(), 'ac-mig-'));
  cpSync('drizzle', partial, { recursive: true });
  const journal = JSON.parse(readFileSync(path.join(partial, 'meta/_journal.json'), 'utf8'));
  journal.entries = journal.entries.filter((e: { idx: number }) => e.idx <= 2);
  writeFileSync(path.join(partial, 'meta/_journal.json'), JSON.stringify(journal));
  rmSync(path.join(partial, '0003_invitations_reuse_admin_invitation.sql'));
}, 120_000);

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end({ timeout: 3 }).catch(() => {})));
  dropDb(FRESH);
  dropDb(UPG);
  rmSync(partial, { recursive: true, force: true });
});

const tables = async (db: ReturnType<typeof postgres>) => (await db`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`).map((r) => r.table_name as string);

describe('migracije na praznoj bazi', () => {
  it('kompletan lanac 0000–0003 prolazi, tačan skup tabela (bez zaostale `invitation`), journal = 4, ponovno pokretanje primjenjuje 0', async () => {
    const r = migrate(FRESH);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/ukupno u journalu: 4/);
    const owner = conn(urls.owner, FRESH);
    expect(await tables(owner)).toEqual(EXPECTED_TABLES);
    expect(await owner`SELECT to_regclass('public.invitation') AS t`).toEqual([{ t: null }]);
    const again = migrate(FRESH);
    expect(again.code).toBe(0);
    expect(again.out).toMatch(/Primijenjeno migracija: 0/);
  });

  it('seed je idempotentan na svježoj bazi (dvostruki seed = isti podaci)', async () => {
    const uploads = mkdtempSync(path.join(tmpdir(), 'ac-chain-up-'));
    process.env.UPLOADS_DIR = uploads;
    const app = conn(urls.app, FRESH);
    const owner = conn(urls.owner, FRESH);
    const db = drizzle(app, { schema });
    const snap = async () => JSON.stringify({ p: await owner`SELECT * FROM property ORDER BY id`, i: await owner`SELECT * FROM property_image ORDER BY property_id, position` });
    expect(await seedDemo(db, { ids: ['demo-01', 'demo-02'] })).toEqual({ inserted: ['demo-01', 'demo-02'], skipped: [] });
    const first = await snap();
    expect(await seedDemo(db, { ids: ['demo-01', 'demo-02'] })).toEqual({ inserted: [], skipped: ['demo-01', 'demo-02'] });
    expect(await snap()).toBe(first);
    rmSync(uploads, { recursive: true, force: true });
  }, 120_000);

  it('efektivne privilegije: PUBLIC nema ništa, ac_app nema DDL, audit_log je zaštićen', async () => {
    const owner = conn(urls.owner, FRESH);
    const app = conn(urls.app, FRESH);
    // PUBLIC (grantee 0) ne smije imati privilegije na tabelama, sekvencama, šemi ni bazi
    const pubTables = await owner`SELECT c.relname FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND a.grantee = 0`;
    expect(pubTables).toEqual([]);
    const pubSchema = await owner`SELECT 1 FROM pg_namespace n, aclexplode(n.nspacl) a WHERE n.nspname = 'public' AND a.grantee = 0`;
    expect(pubSchema).toEqual([]);
    const pubDb = await owner`SELECT 1 FROM pg_database d, aclexplode(d.datacl) a WHERE d.datname = ${FRESH} AND a.grantee = 0`;
    expect(pubDb).toEqual([]);
    const pubFn = await owner`SELECT p.proname FROM pg_proc p, aclexplode(p.proacl) a WHERE p.pronamespace = 'public'::regnamespace AND a.grantee = 0`;
    expect(pubFn).toEqual([]);
    // runtime DDL zabranjen
    for (const ddl of ['CREATE TABLE x (id int)', 'ALTER TABLE property ADD COLUMN x int', 'DROP TABLE property', 'CREATE INDEX x ON property (title)', 'TRUNCATE property', 'CREATE SCHEMA s', 'CREATE TEMP TABLE t (id int)', 'CREATE FUNCTION f() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$'])
      await expect(app.unsafe(ddl), ddl).rejects.toMatchObject({ code: '42501' });
    // audit_log: INSERT/SELECT da; UPDATE/DELETE/TRUNCATE ne
    await app`INSERT INTO audit_log (action) VALUES ('chain.test')`;
    await expect(app`UPDATE audit_log SET action = 'x'`).rejects.toMatchObject({ code: '42501' });
    await expect(app`DELETE FROM audit_log`).rejects.toMatchObject({ code: '42501' });
    await expect(app.unsafe('TRUNCATE audit_log')).rejects.toMatchObject({ code: '42501' });
    await expect(app`SELECT purge_audit_log(interval '89 days')`).rejects.toMatchObject({ code: 'P0001' });
  });
});

describe('upgrade sa prethodne šeme (stanje poslije 0002, sa podacima)', () => {
  it('0000–0002 → podaci → 0003: podaci ostaju, `invitation` nestaje, admin_invitation dobija nove kolone, pravila rade', async () => {
    const r1 = migrate(UPG, partial);
    expect(r1.code, r1.out).toBe(0);
    const owner = conn(urls.owner, UPG);
    expect(await tables(owner)).toContain('invitation'); // šema prije ispravke
    await owner`INSERT INTO "user" (id, name, email, email_verified, role) VALUES ('u1', 'Stari Owner', 'stari@primjer.invalid', true, 'owner')`;
    await owner`INSERT INTO property (id, slug, transaction, kind, structure, title, summary, city, area) VALUES ('pu1', 'pu1', 'sale', 'apartment', 'studio', 'Stari oglas', 's', 'Tivat', 30)`;
    await owner`INSERT INTO admin_invitation (id, email, role, token_hash, expires_at, invited_by) VALUES ('inv-stara', 'stara@primjer.invalid', 'admin', 'hash-stara', now() + interval '1 day', 'u1')`;
    const r2 = migrate(UPG);
    expect(r2.code, r2.out).toBe(0);
    expect(r2.out).toMatch(/Primijenjeno migracija: 1 \(ukupno u journalu: 4\)/);
    expect(await tables(owner)).toEqual(EXPECTED_TABLES);
    expect(await owner`SELECT title FROM property WHERE id = 'pu1'`).toEqual([{ title: 'Stari oglas' }]);
    expect(await owner`SELECT email FROM "user" WHERE id = 'u1'`).toEqual([{ email: 'stari@primjer.invalid' }]);
    const inv = await owner`SELECT email, role, sent_at, revoked_at, id FROM admin_invitation`;
    expect(inv).toHaveLength(1);
    expect(inv[0]).toMatchObject({ email: 'stara@primjer.invalid', role: 'admin', sent_at: null, revoked_at: null });
    // nova pravila: jedna aktivna pozivnica po emailu; uloga samo owner/admin; novi redovi dobijaju id sami
    await expect(owner`INSERT INTO admin_invitation (email, role, token_hash, expires_at, invited_by) VALUES ('stara@primjer.invalid', 'admin', 'h2', now() + interval '1 day', 'u1')`).rejects.toMatchObject({ code: '23505' });
    await expect(owner`INSERT INTO admin_invitation (email, role, token_hash, expires_at, invited_by) VALUES ('x@primjer.invalid', 'superuser', 'h3', now() + interval '1 day', 'u1')`).rejects.toMatchObject({ code: '23514' });
    // privilegije poslije upgrade-a su iste kao na svježoj bazi
    const app = conn(urls.app, UPG);
    await expect(app.unsafe('DROP TABLE property')).rejects.toMatchObject({ code: '42501' });
    await expect(app`DELETE FROM audit_log`).rejects.toMatchObject({ code: '42501' });
    expect(await owner`SELECT c.relname FROM pg_class c, aclexplode(c.relacl) a WHERE c.relnamespace = 'public'::regnamespace AND a.grantee = 0`).toEqual([]);
  });
});
