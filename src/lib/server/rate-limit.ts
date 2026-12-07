import 'server-only';
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '@/db/schema';

// Rate limit po emailu u bazi (plan §5), uz Better Auth rate limit po putanji. Isti `rate_limit` tabela, drugi prostor
// ključeva (`email:<scope>:<sha256>`): email se nikad ne čuva u čitljivom obliku. Fiksni prozor, atomično (jedan upsert).
type Db = PostgresJsDatabase<typeof schema>;

export interface Limit {
  max: number;
  windowSec: number;
}

export interface Consumed {
  allowed: boolean;
  count: number;
  retryAfterSec: number;
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function emailKey(scope: string, email: string): string {
  return `email:${scope}:${createHash('sha256').update(normalizeEmail(email)).digest('hex')}`;
}

export async function consume(db: Db, key: string, limit: Limit, nowMs = Date.now()): Promise<Consumed> {
  const windowMs = limit.windowSec * 1000;
  const rows = (await db.execute(sql`
    INSERT INTO rate_limit (id, key, count, last_request)
    VALUES (gen_random_uuid()::text, ${key}, 1, ${nowMs})
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limit.last_request <= ${nowMs - windowMs} THEN 1 ELSE rate_limit.count + 1 END,
      last_request = CASE WHEN rate_limit.last_request <= ${nowMs - windowMs} THEN ${nowMs} ELSE rate_limit.last_request END
    RETURNING count, last_request
  `)) as unknown as { count: number; last_request: string | number }[];
  const row = rows[0]!;
  const count = Number(row.count);
  const start = Number(row.last_request);
  return { allowed: count <= limit.max, count, retryAfterSec: Math.max(1, Math.ceil((start + windowMs - nowMs) / 1000)) };
}
