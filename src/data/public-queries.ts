import 'server-only';
import { and, asc, eq, inArray, type SQL } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import type { Property } from '@/lib/properties/types';
import { rowToProperty } from './property-mapper';

// Javni query layer (plan §8). `publication = 'published'` je ugrađen u JEDINI izvor uslova (`where`),
// pa nijedna funkcija ne može vratiti draft ili archived. Sold/rented ostaju (dostupni po URL-u).
export type Db = PostgresJsDatabase<typeof schema>;
export interface PublicQueryOptions {
  /** Kad je false, `is_demo` oglasi se ne vraćaju (zamjena za `agency.demoMode` kod fixture-a). */
  includeDemo: boolean;
}

const { property, propertyImage } = schema;

function where(opts: PublicQueryOptions, extra?: SQL): SQL {
  const parts = [eq(property.publication, 'published')];
  if (!opts.includeDemo) parts.push(eq(property.isDemo, false));
  if (extra) parts.push(extra);
  return and(...parts) as SQL;
}

async function load(db: Db, condition: SQL): Promise<Property[]> {
  // Stabilan redosljed (id): isti ulaz daje isti redosljed kod izjednačenih datuma pri sortiranju.
  const rows = await db.select().from(property).where(condition).orderBy(asc(property.id));
  if (rows.length === 0) return [];
  const images = await db
    .select()
    .from(propertyImage)
    .where(
      inArray(
        propertyImage.propertyId,
        rows.map((r) => r.id),
      ),
    )
    .orderBy(asc(propertyImage.propertyId), asc(propertyImage.position));
  const byProperty = new Map<string, (typeof images)[number][]>();
  for (const img of images) byProperty.set(img.propertyId, [...(byProperty.get(img.propertyId) ?? []), img]);
  return rows.map((r) => rowToProperty(r, byProperty.get(r.id) ?? []));
}

export const listPublishedProperties = (db: Db, opts: PublicQueryOptions) => load(db, where(opts));

export async function getPublishedPropertyBySlug(db: Db, opts: PublicQueryOptions, slug: string) {
  return (await load(db, where(opts, eq(property.slug, slug))))[0] ?? null;
}

export async function listPublishedPropertiesByIds(db: Db, opts: PublicQueryOptions, ids: string[]) {
  if (ids.length === 0) return [];
  return load(db, where(opts, inArray(property.id, ids)));
}

export async function listPublishedSlugs(db: Db, opts: PublicQueryOptions): Promise<string[]> {
  const rows = await db.select({ slug: property.slug }).from(property).where(where(opts)).orderBy(asc(property.id));
  return rows.map((r) => r.slug);
}
