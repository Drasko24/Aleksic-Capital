// Faza 0: efektivne privilegije uloga ac_app i ac_owner i izolacija od drugih baza.
// Radi samo nad *_test bazom (guard). Probni objekti imaju prefiks phase0_ i čiste se na kraju.
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testUrls, withDatabase } from "./guard";

const { app: appUrl, owner: ownerUrl } = testUrls();
const opts = { max: 1, connect_timeout: 5, onnotice: () => {} };
const app = postgres(appUrl, opts);
const owner = postgres(ownerUrl, opts);

/** SQLSTATE greške (42501 = insufficient_privilege), ili 'OK' ako je upit prošao. */
async function code(run: () => PromiseLike<unknown>): Promise<string> {
  try {
    await run();
    return "OK";
  } catch (e) {
    return (e as { code?: string }).code ?? String(e);
  }
}

const CLEAN = `
  DROP TABLE IF EXISTS phase0_probe, phase0_audit;
  DROP FUNCTION IF EXISTS phase0_fn();
`;

beforeAll(async () => {
  await owner.unsafe(CLEAN);
  await owner.unsafe(`
    CREATE TABLE phase0_probe (id serial PRIMARY KEY, v text);
    CREATE TABLE phase0_audit (id serial PRIMARY KEY, v text);
    REVOKE UPDATE, DELETE, TRUNCATE ON phase0_audit FROM ac_app;
    CREATE FUNCTION phase0_fn() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;
  `);
});

afterAll(async () => {
  await owner.unsafe(CLEAN);
  await app.end({ timeout: 5 });
  await owner.end({ timeout: 5 });
});

describe("uloge i baza", () => {
  it("spaja se na *_test bazu kao ac_app i ac_owner", async () => {
    const [a] = await app`select current_user as u, current_database() as d`;
    const [o] = await owner`select current_user as u, current_database() as d`;
    expect(a).toEqual({ u: "ac_app", d: expect.stringMatching(/_test$/) });
    expect(o).toEqual({ u: "ac_owner", d: a!.d });
  });

  it("nijedna uloga nije superuser niti smije CREATEDB/CREATEROLE/REPLICATION/BYPASSRLS", async () => {
    const rows =
      await app`select rolname, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
      from pg_roles where rolname in ('ac_app','ac_owner')`;
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect([
        r.rolsuper,
        r.rolcreatedb,
        r.rolcreaterole,
        r.rolreplication,
        r.rolbypassrls,
      ]).toEqual([false, false, false, false, false]);
    }
  });

  it("ac_app nije član nijedne druge uloge i ne može SET ROLE ac_owner", async () => {
    const [m] = await app`select count(*)::int as n from pg_auth_members
      where member = (select oid from pg_roles where rolname = 'ac_app')`;
    expect(m!.n).toBe(0);
    expect(await code(() => app.unsafe("SET ROLE ac_owner"))).toBe("42501");
  });
});

describe("ac_app: runtime bez DDL", () => {
  it("ne može praviti tabele, šeme, funkcije ni privremene tabele", async () => {
    expect(
      await code(() => app.unsafe("CREATE TABLE phase0_denied (id int)")),
    ).toBe("42501");
    expect(await code(() => app.unsafe("CREATE SCHEMA phase0_denied"))).toBe(
      "42501",
    );
    expect(
      await code(() =>
        app.unsafe(
          "CREATE FUNCTION phase0_denied() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$",
        ),
      ),
    ).toBe("42501");
    expect(
      await code(() => app.unsafe("CREATE TEMP TABLE phase0_denied (id int)")),
    ).toBe("42501");
  });

  it("nad tabelom ac_owner-a ima DML, ali ne DROP, ALTER, TRUNCATE ni CREATE INDEX", async () => {
    expect(
      await code(() => app`insert into phase0_probe (v) values ('a')`),
    ).toBe("OK");
    expect(await code(() => app`update phase0_probe set v = 'b'`)).toBe("OK");
    expect(await code(() => app`select * from phase0_probe`)).toBe("OK");
    expect(await code(() => app`delete from phase0_probe`)).toBe("OK");
    expect(await code(() => app.unsafe("DROP TABLE phase0_probe"))).toBe(
      "42501",
    );
    expect(
      await code(() => app.unsafe("ALTER TABLE phase0_probe ADD COLUMN x int")),
    ).toBe("42501");
    expect(await code(() => app.unsafe("TRUNCATE phase0_probe"))).toBe("42501");
    expect(
      await code(() =>
        app.unsafe("CREATE INDEX phase0_idx ON phase0_probe (v)"),
      ),
    ).toBe("42501");
  });

  it("sekvence rade (insert sa serial), a funkcije nisu izvršive dok se ne odobre", async () => {
    const [r] =
      await app`insert into phase0_probe (v) values ('seq') returning id`;
    expect(r!.id).toBeGreaterThan(0);
    expect(await code(() => app`select phase0_fn()`)).toBe("42501");
    await owner.unsafe("GRANT EXECUTE ON FUNCTION phase0_fn() TO ac_app");
    expect(await code(() => app`select phase0_fn()`)).toBe("OK");
  });

  it("obrazac za audit_log: REVOKE UPDATE/DELETE/TRUNCATE nadjačava default privilegije", async () => {
    expect(
      await code(() => app`insert into phase0_audit (v) values ('x')`),
    ).toBe("OK");
    expect(await code(() => app`select * from phase0_audit`)).toBe("OK");
    expect(await code(() => app`update phase0_audit set v = 'y'`)).toBe(
      "42501",
    );
    expect(await code(() => app`delete from phase0_audit`)).toBe("42501");
    expect(await code(() => app.unsafe("TRUNCATE phase0_audit"))).toBe("42501");
  });
});

describe("efektivne privilegije, uključujući nasljeđivanje kroz PUBLIC", () => {
  it("ac_app nema CREATE/TEMP na bazi ni CREATE na šemi public", async () => {
    const [p] = await app`select
      has_database_privilege('ac_app', current_database(), 'CREATE') as db_create,
      has_database_privilege('ac_app', current_database(), 'TEMP') as db_temp,
      has_schema_privilege('ac_app', 'public', 'CREATE') as schema_create,
      has_schema_privilege('ac_app', 'public', 'USAGE') as schema_usage`;
    expect(p).toEqual({
      db_create: false,
      db_temp: false,
      schema_create: false,
      schema_usage: true,
    });
  });

  it("PUBLIC (grantee 0) nema nikakve privilegije na bazama aplikacije ni na šemi public", async () => {
    const db =
      await app`select d.datname, a.privilege_type from pg_database d, aclexplode(d.datacl) a
      where a.grantee = 0 and d.datname in ('postgres','template1','ac_decoy', current_database())`;
    expect(db).toEqual([]);
    const sch =
      await app`select a.privilege_type from pg_namespace n, aclexplode(n.nspacl) a
      where a.grantee = 0 and n.nspname = 'public'`;
    expect(sch).toEqual([]);
  });

  it("PUBLIC nema EXECUTE na funkcijama koje pravi ac_owner (default privilegije)", async () => {
    const rows =
      await app`select a.privilege_type from pg_proc p, aclexplode(p.proacl) a
      where a.grantee = 0 and p.proname = 'phase0_fn'`;
    expect(rows).toEqual([]);
  });
});

describe("izolacija od drugih baza", () => {
  const others = ["postgres", "template1", "ac_decoy"];

  it.each(others)("ac_app ne može da se spoji na %s", async (db) => {
    const c = postgres(withDatabase(appUrl, db), opts);
    try {
      expect(await code(() => c`select 1`)).toBe("42501");
    } finally {
      await c.end({ timeout: 5 });
    }
  });

  it.each(others)("ac_owner ne može da se spoji na %s", async (db) => {
    const c = postgres(withDatabase(ownerUrl, db), opts);
    try {
      expect(await code(() => c`select 1`)).toBe("42501");
    } finally {
      await c.end({ timeout: 5 });
    }
  });

  it("has_database_privilege(CONNECT) je false za druge baze", async () => {
    const rows =
      await app`select datname, has_database_privilege('ac_app', datname, 'CONNECT') as c
      from pg_database where datname in ('postgres','template1','ac_decoy') order by datname`;
    expect(rows.map((r) => [r.datname, r.c])).toEqual([
      ["ac_decoy", false],
      ["postgres", false],
      ["template1", false],
    ]);
  });
});
