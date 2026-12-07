import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { testUrls } from "./guard";

describe("src/lib/server/db.ts", () => {
  it("bez DATABASE_URL baca tek pri prvom korišćenju, ne pri importu", async () => {
    const saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    const mod = await import("@/lib/server/db"); // import ne smije pasti
    expect(() => mod.getDb()).toThrow(/DATABASE_URL/);
    process.env.DATABASE_URL = saved;
  });

  it("radi sa bilo kojim validnim DATABASE_URL (ovdje test baza kao ac_app)", async () => {
    process.env.DATABASE_URL = testUrls().app;
    const { getDb, closeDb } = await import("@/lib/server/db");
    const rows = await getDb().execute(
      sql`select current_user as u, current_database() as d`,
    );
    expect(rows[0]).toEqual({
      u: "ac_app",
      d: expect.stringMatching(/_test$/),
    });
    expect(getDb()).toBe(getDb());
    await closeDb();
  });
});

afterAll(async () => {
  const { closeDb } = await import("@/lib/server/db");
  await closeDb();
});
