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

export function getDb() {
  if (!g.__acDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL nije postavljen (vidi .env.example)');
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
