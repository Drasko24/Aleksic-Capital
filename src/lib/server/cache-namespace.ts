import 'server-only';
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { getDb } from './db';

/**
 * Identitet baze za ključeve Data Cache-a (§8): dvije baze ne smiju dijeliti keširane podatke, čak ni kad imaju
 * isto ime. Sastoji se od hosta, porta, imena baze i OID-a baze u toj instanci (razlikuje instance iza istog
 * host:port, npr. poslije ponovnog kreiranja), pa se hešira. Credentials nikad ne ulaze u ključ.
 */
export function namespaceOf(url: string, databaseOid: number | string): string {
  const u = new URL(url);
  const id = [u.hostname.toLowerCase(), u.port || '5432', decodeURIComponent(u.pathname.replace(/^\//, '')), String(databaseOid)].join('|');
  return createHash('sha256').update(id).digest('hex').slice(0, 16);
}

let memo: { url: string; ns: string } | undefined;

export async function cacheNamespace(): Promise<string> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL nije postavljen (vidi .env.example)');
  if (memo?.url === url) return memo.ns;
  const rows = (await getDb().execute(
    sql`SELECT oid::text AS oid FROM pg_database WHERE datname = current_database()`,
  )) as unknown as { oid: string }[];
  const oid = rows[0]?.oid;
  if (!oid) throw new Error('Ne mogu odrediti identitet baze za keš');
  memo = { url, ns: namespaceOf(url, oid) };
  return memo.ns;
}
