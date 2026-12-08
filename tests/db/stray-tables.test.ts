// Nalaz 12: u bazi nema tabela van migracija (šema `public`), pa ni onih sa privilegijama za ac_app.
import { getTableName, is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { afterAll, describe, expect, it } from 'vitest';
import * as authSchema from '@/db/auth-schema';
import * as appSchema from '@/db/schema';
import { connect } from '../helpers/auth-env';

const env = connect();
afterAll(async () => {
  await env.app.end();
  await env.owner.end();
});

describe('tabele van migracija', () => {
  it('public sadrži tačno tabele iz drizzle šeme (bez zaostalih, npr. phase0_denied)', async () => {
    const expected = (Object.values({ ...authSchema, ...appSchema }) as unknown[]).filter((t): t is PgTable => is(t, PgTable)).map((t) => getTableName(t));
    const actual = (await env.owner`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`).map((r) => r.tablename as string);
    expect([...actual].sort()).toEqual([...new Set(expected)].sort());
  });
});
