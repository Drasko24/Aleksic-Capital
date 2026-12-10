import 'server-only';
import { and, asc, count, eq, getTableColumns, inArray, type SQL } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import { toIndexEntry } from '@/lib/properties/repository';
import type { Property, PropertyIndexEntry } from '@/lib/properties/types';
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

export async function getPublishedPropertyBySlug(db: Db, opts: PublicQueryOptions, slug: string) {
  return (await load(db, where(opts, eq(property.slug, slug))))[0] ?? null;
}

export async function listPublishedSlugs(db: Db, opts: PublicQueryOptions): Promise<string[]> {
  const rows = await db.select({ slug: property.slug }).from(property).where(where(opts)).orderBy(asc(property.id));
  return rows.map((r) => r.slug);
}

/**
 * Lagan indeks svih objavljenih oglasa (plan §8): bez opisa i galerije; samo naslovna fotografija i broj fotografija.
 * Isti mapper kao puni oglas, pa se oblik ne može razići (contract test).
 */
export async function listPublishedIndex(db: Db, opts: PublicQueryOptions): Promise<PropertyIndexEntry[]> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- opis se namjerno izostavlja iz indeksa
  const { description, ...columns } = getTableColumns(property);
  const rows = await db.select(columns).from(property).where(where(opts)).orderBy(asc(property.id));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [covers, counts] = await Promise.all([
    db
      .selectDistinctOn([propertyImage.propertyId])
      .from(propertyImage)
      .where(inArray(propertyImage.propertyId, ids))
      .orderBy(asc(propertyImage.propertyId), asc(propertyImage.position)),
    db
      .select({ propertyId: propertyImage.propertyId, n: count() })
      .from(propertyImage)
      .where(inArray(propertyImage.propertyId, ids))
      .groupBy(propertyImage.propertyId),
  ]);
  const coverOf = new Map(covers.map((c) => [c.propertyId, c]));
  const countOf = new Map(counts.map((c) => [c.propertyId, c.n]));
  return rows.map((r) => {
    const cover = coverOf.get(r.id);
    const entry = toIndexEntry(rowToProperty({ ...r, description: [] }, cover ? [cover as typeof propertyImage.$inferSelect] : []));
    return { ...entry, imageCount: countOf.get(r.id) ?? 0 };
  });
}
