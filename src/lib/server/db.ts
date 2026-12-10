import 'server-only';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '@/db/schema';

type Db = ReturnType<typeof create>;

function create(url: string) {
  const client = postgres(url, { max: 10, connect_timeout: 5, idle_timeout: 20 });
  return { client, db: drizzle(client, { schema }) };
}

// Jedan pool po procesu (i kroz dev HMR). Bez URL-a se ne pada pri importu, nego pri prvom upitu:
// `next build` mora prolaziti bez baze.
const g = globalThis as typeof globalThis & { __acDb?: Db };

/**
 * Zaštita: u test okruženju (NODE_ENV=test, vitest) globalni klijent smije samo na bazu čije ime završava na _test ili _e2e.
 * Bez ovoga bi test koji zaboravi postaviti DATABASE_URL pisao u razvojnu bazu.
 */
function assertTestEnvDatabase(url: string) {
  if (process.env.NODE_ENV !== 'test') return;
  let name = '';
  try {
    name = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  } catch {}
  if (!/_(test|e2e)$/.test(name)) throw new Error(`db: u test okruženju baza "${name}" ne završava na _test/_e2e, odbijeno`);
}

export function getDb() {
  if (!g.__acDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL nije postavljen (vidi .env.example)');
    assertTestEnvDatabase(url);
    g.__acDb = create(url);
  }
  return g.__acDb.db;
}

export async function closeDb() {
  const current = g.__acDb;
  g.__acDb = undefined;
  await current?.client.end({ timeout: 5 });
}

/** Sirovi klijent istog pool-a (cleanup traži rezervisanu konekciju za advisory lock). */
export function getSql() {
  getDb();
  return g.__acDb!.client;
}
