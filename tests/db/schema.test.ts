// Faza 1: efekat migracija nad stvarnom šemom. Samo *_test baza (guard); probni redovi imaju prefiks p1test-.
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testUrls } from "./guard";

const { app: appUrl, owner: ownerUrl } = testUrls();
const opts = { max: 1, connect_timeout: 5, onnotice: () => {} };
const app = postgres(appUrl, opts);
const owner = postgres(ownerUrl, opts);

async function code(run: () => PromiseLike<unknown>): Promise<string> {
  try {
    await run();
    return "OK";
  } catch (e) {
    return (e as { code?: string }).code ?? String(e);
  }
}

const P = "p1test-prop";
const insertProperty = (id: string) =>
  owner`INSERT INTO property (id, slug, transaction, kind, structure, title, summary, city, area)
        VALUES (${id}, ${id}, 'sale', 'apartment', 'studio', 't', 's', 'Tivat', 30)`;

beforeAll(async () => {
  await owner`DELETE FROM property WHERE id LIKE 'p1test-%'`;
  await owner`DELETE FROM audit_log WHERE action LIKE 'p1test.%'`;
  await insertProperty(P);
});

afterAll(async () => {
  await owner`DELETE FROM property WHERE id LIKE 'p1test-%'`;
  await owner`DELETE FROM audit_log WHERE action LIKE 'p1test.%'`;
  await app.end();
  await owner.end();
});

describe("migracije od nule", () => {
  it("sve tabele postoje u public, journal ima 5 primijenjenih migracija", async () => {
    const t = await owner`SELECT table_name FROM information_schema.tables WHERE table_schema='public'`;
    const names = t.map((r) => r.table_name).sort();
    expect(names).toEqual(
      ["account", "admin_invitation", "audit_log", "password_reset", "property", "property_image", "rate_limit", "session", "user", "verification"].sort(),
    );
    const [{ n } = { n: -1 }] = await owner`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`;
    expect(n).toBe(5);
  });
});

describe("ac_app: privilegije nad šemom", () => {
  it("nema DDL", async () => {
    expect(await code(() => app.unsafe("CREATE TABLE p1test_ddl (id int)"))).toBe("42501");
    expect(await code(() => app.unsafe("ALTER TABLE property ADD COLUMN p1test_x int"))).toBe("42501");
    expect(await code(() => app.unsafe("DROP TABLE property"))).toBe("42501");
  });

  it("audit_log: SELECT i INSERT da, UPDATE/DELETE/TRUNCATE ne", async () => {
    expect(await code(() => app`INSERT INTO audit_log (action) VALUES ('p1test.insert')`)).toBe("OK");
    expect(await code(() => app`SELECT count(*) FROM audit_log`)).toBe("OK");
    expect(await code(() => app`UPDATE audit_log SET action='p1test.x' WHERE action='p1test.insert'`)).toBe("42501");
    expect(await code(() => app`DELETE FROM audit_log WHERE action='p1test.insert'`)).toBe("42501");
    expect(await code(() => app.unsafe("TRUNCATE audit_log"))).toBe("42501");
  });

  it("nad poslovnim tabelama ima DML", async () => {
    expect(await code(() => app`UPDATE property SET title='t2' WHERE id=${P}`)).toBe("OK");
  });
});

describe("purge_audit_log", () => {
  it("odbija retenciju kraću od 90 dana", async () => {
    expect(await code(() => app`SELECT purge_audit_log(interval '89 days')`)).toBe("P0001");
  });

  it("briše samo stare zapise i radi kao ac_app", async () => {
    await owner`INSERT INTO audit_log (at, action) VALUES (now() - interval '200 days', 'p1test.old'), (now(), 'p1test.new')`;
    expect(await code(() => app`SELECT purge_audit_log(interval '90 days')`)).toBe("OK");
    const left = await owner`SELECT action FROM audit_log WHERE action LIKE 'p1test.%'`;
    const actions = left.map((r) => r.action);
    expect(actions).not.toContain("p1test.old");
    expect(actions).toContain("p1test.new");
  });

  it("nije izvršiva za PUBLIC (druga uloga bez GRANT-a)", async () => {
    const [{ ok } = { ok: null }] = await owner`SELECT has_function_privilege('public', 'purge_audit_log(interval)', 'EXECUTE') AS ok`;
    expect(ok).toBe(false);
  });
});

describe("property_image", () => {
  const img = (n: number, pos: number) => ({
    key: `properties/${P}/00000000-0000-4000-8000-00000000000${n}`,
    pos,
  });

  it("zamjena pozicija u jednoj transakciji prolazi (DEFERRABLE), van transakcije duplikat pada", async () => {
    const a = img(1, 0);
    const b = img(2, 1);
    for (const i of [a, b]) {
      await owner`INSERT INTO property_image (property_id, storage_key, width, height, alt, position) VALUES (${P}, ${i.key}, 100, 100, 'alt', ${i.pos})`;
    }
    expect(await code(() => owner`UPDATE property_image SET position = 0 WHERE storage_key = ${b.key}`)).toBe("23505");
    await owner.begin(async (tx) => {
      await tx`UPDATE property_image SET position = 1 WHERE storage_key = ${a.key}`;
      await tx`UPDATE property_image SET position = 0 WHERE storage_key = ${b.key}`;
    });
    const rows = await owner`SELECT storage_key, position FROM property_image WHERE property_id = ${P} ORDER BY position`;
    expect(rows.map((r) => r.storage_key)).toEqual([b.key, a.key]);
  });

  it("CHECK ograničenja: dimenzije, pozicija, prazan alt", async () => {
    const k = (n: number) => `properties/${P}/00000000-0000-4000-8000-0000000001${n}0`;
    expect(await code(() => owner`INSERT INTO property_image (property_id, storage_key, width, height, alt, position) VALUES (${P}, ${k(1)}, 0, 10, 'a', 5)`)).toBe("23514");
    expect(await code(() => owner`INSERT INTO property_image (property_id, storage_key, width, height, alt, position) VALUES (${P}, ${k(2)}, 10, 10, 'a', -1)`)).toBe("23514");
    expect(await code(() => owner`INSERT INTO property_image (property_id, storage_key, width, height, alt, position) VALUES (${P}, ${k(3)}, 10, 10, '  ', 5)`)).toBe("23514");
  });

  it("brisanje nekretnine briše fotografije (CASCADE)", async () => {
    await insertProperty("p1test-cascade");
    await owner`INSERT INTO property_image (property_id, storage_key, width, height, alt, position) VALUES ('p1test-cascade', 'properties/p1test-cascade/00000000-0000-4000-8000-000000000999', 10, 10, 'a', 0)`;
    await owner`DELETE FROM property WHERE id = 'p1test-cascade'`;
    const [{ n } = { n: -1 }] = await owner`SELECT count(*)::int AS n FROM property_image WHERE property_id = 'p1test-cascade'`;
    expect(n).toBe(0);
  });
});
