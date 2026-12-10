// Stavka prije faze 2: scripts/migrate.mjs vraća exit != 0 na neispravnu migraciju i ne mijenja bazu.
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { testUrls } from "./guard";

const { owner: ownerUrl } = testUrls();
const owner = postgres(ownerUrl, { max: 1, connect_timeout: 5, onnotice: () => {} });
const tmp = mkdtempSync(path.join(tmpdir(), "ac-migrate-"));

afterAll(async () => {
  await owner`DROP TABLE IF EXISTS p2test_migrate_marker`;
  await owner.end();
  rmSync(tmp, { recursive: true, force: true });
});

function run(folder?: string) {
  const r = spawnSync("node", ["scripts/migrate.mjs", ...(folder ? [folder] : [])], {
    env: { ...process.env, MIGRATE_DATABASE_URL: ownerUrl },
    encoding: "utf8",
  });
  return { status: r.status, out: r.stdout + r.stderr };
}

const journalCount = async () =>
  (await owner`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`)[0]!.n as number;

describe("scripts/migrate.mjs", () => {
  it("već primijenjene migracije: exit 0 i 0 novih", () => {
    // Ne zavisi od toga je li global setup već migrirao: prvi prolaz dovodi bazu u stanje „sve primijenjeno”.
    expect(run().status).toBe(0);
    const r = run();
    expect(r.status).toBe(0);
    expect(r.out).toContain("Primijenjeno migracija: 0");
  });

  it("neispravna migracija: exit != 0, ništa se ne primjenjuje (ni valjani prvi dio)", async () => {
    const dir = path.join(tmp, "bad");
    cpSync("drizzle", dir, { recursive: true });
    const journalPath = path.join(dir, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf8"));
    journal.entries.push({ idx: journal.entries.length, version: "7", when: Date.now() + 60_000, tag: "9999_bad", breakpoints: true });
    writeFileSync(journalPath, JSON.stringify(journal));
    writeFileSync(
      path.join(dir, "9999_bad.sql"),
      "CREATE TABLE p2test_migrate_marker (id int);\n--> statement-breakpoint\nALTER TABLE ne_postoji_tabela ADD COLUMN x int;\n",
    );

    const before = await journalCount();
    const r = run(dir);
    expect(r.status).not.toBe(0);
    expect(r.out).toContain("Migracija nije uspjela");
    expect(await journalCount()).toBe(before);
    const rows = await owner`SELECT to_regclass('public.p2test_migrate_marker') AS t`;
    expect(rows[0]?.t).toBeNull();
  });

  it("bez MIGRATE_DATABASE_URL: exit 1", () => {
    const env = { ...process.env };
    delete env.MIGRATE_DATABASE_URL;
    const r = spawnSync("node", [path.resolve("scripts/migrate.mjs")], { env: { ...env, HOME: tmp }, encoding: "utf8", cwd: tmp });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("MIGRATE_DATABASE_URL nije postavljen");
  });
});
