import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { eq, or } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { processImage } from '@/lib/server/images';
import { deleteVariants, newStorageKey, saveVariants } from '@/lib/server/storage';
import type { Property } from '@/lib/properties/types';
import { demoProperties } from './fixtures/properties';
import { euroToCents } from './property-mapper';
import type { Db } from './public-queries';

// Seed demo oglasa (plan §4). Idempotentan i nerazarajući: oglas koji već postoji (po id-ju ili slug-u) se
// preskače u cjelini, pa se admin izmjene (tekst, status, fotografije) nikad ne prepisuju. Seed ne briše ništa.
// Fotografije prolaze isti pipeline kao upload (processImage + saveVariants); izvor su fajlovi u public/.

export interface SeedOptions {
  /** Korijen statičkih fajlova iz kojeg se čitaju izvorne fotografije. */
  publicDir?: string;
  /** Samo ovi ID-jevi (za testove); default su svi demo oglasi. */
  ids?: string[];
}

export interface SeedResult {
  inserted: string[];
  skipped: string[];
}

export function propertyToInsert(p: Property): typeof schema.property.$inferInsert {
  return {
    id: p.id,
    slug: p.slug,
    reference: p.reference ?? null,
    isDemo: p.isDemo,
    publication: 'published',
    availability: p.status,
    featured: p.featured ?? false,
    publishedAt: new Date(`${p.publishedAt}T00:00:00Z`),
    slugLocked: true, // objavljeni oglas ima zaključan slug (§2.6)
    transaction: p.transaction,
    kind: p.kind,
    structure: p.structure,
    title: p.title,
    summary: p.summary,
    description: p.description,
    priceCents: p.price ? euroToCents(p.price.amount) : null,
    priceNegotiable: p.price?.negotiable ?? false,
    depositCents: p.deposit === undefined ? null : euroToCents(p.deposit),
    city: p.location.city,
    district: p.location.district ?? null,
    locationNote: p.location.note ?? null,
    distanceToCenterM: p.location.distanceToCenterM ?? null,
    nearby: p.location.nearby ?? [],
    area: p.area,
    terraceArea: p.terraceArea ?? null,
    bedrooms: p.bedrooms ?? null,
    bathrooms: p.bathrooms ?? null,
    floor: p.floor ?? null,
    totalFloors: p.totalFloors ?? null,
    yearBuilt: p.yearBuilt ?? null,
    furnishing: p.furnishing ?? null,
    heating: p.heating ?? null,
    orientation: p.orientation ?? null,
    joinery: p.joinery ?? null,
    energyClass: p.energyClass ?? null,
    parkingSpaces: p.parkingSpaces ?? null,
    availableFrom: p.availableFrom ?? null,
    minimumLeaseMonths: p.minimumLeaseMonths ?? null,
    amenities: p.amenities,
    agentSlug: p.agentSlug ?? null,
  };
}

/** `/images/x.webp?v=2` → `<publicDir>/images/x.webp` */
function sourceFile(publicDir: string, src: string): string {
  const rel = src.split('?')[0] ?? src;
  const file = path.resolve(publicDir, `.${rel}`);
  if (!file.startsWith(path.resolve(publicDir) + path.sep)) throw new Error(`Putanja izvan public/: ${src}`);
  return file;
}

export async function seedDemo(db: Db, options: SeedOptions = {}): Promise<SeedResult> {
  const publicDir = options.publicDir ?? path.resolve('public');
  const result: SeedResult = { inserted: [], skipped: [] };

  for (const p of demoProperties) {
    if (options.ids && !options.ids.includes(p.id)) continue;

    const existing = await db
      .select({ id: schema.property.id })
      .from(schema.property)
      .where(or(eq(schema.property.id, p.id), eq(schema.property.slug, p.slug)))
      .limit(1);
    if (existing.length > 0) {
      result.skipped.push(p.id);
      continue;
    }

    // Prvo fajlovi (van transakcije), pa baza; ako baza padne, fajlovi se brišu (obrnuto bi ostavilo oglas bez slika).
    const written: { key: string; widths: number[]; width: number; height: number; blur: string; src: Property['images'][number] }[] = [];
    try {
      for (const image of p.images) {
        const processed = await processImage(await readFile(sourceFile(publicDir, image.src)));
        const key = newStorageKey(p.id);
        const widths = await saveVariants(key, processed.variants);
        written.push({ key, widths, width: processed.width, height: processed.height, blur: processed.blurDataUrl, src: image });
      }

      const inserted = await db.transaction(async (tx) => {
        const rows = await tx
          .insert(schema.property)
          .values(propertyToInsert(p))
          .onConflictDoNothing()
          .returning({ id: schema.property.id });
        if (rows.length === 0) return false; // utrka sa drugim seedom/adminom
        await tx.insert(schema.propertyImage).values(
          written.map((w, position) => ({
            propertyId: p.id,
            storageKey: w.key,
            width: w.width,
            height: w.height,
            blurDataUrl: w.blur,
            alt: w.src.alt,
            position,
            credit: w.src.credit ?? null,
            illustrative: w.src.illustrative ?? false,
          })),
        );
        return true;
      });

      if (inserted) {
        result.inserted.push(p.id);
      } else {
        await Promise.all(written.map((w) => deleteVariants(w.key, w.widths)));
        result.skipped.push(p.id);
      }
    } catch (e) {
      await Promise.all(written.map((w) => deleteVariants(w.key, w.widths).catch(() => {})));
      throw e;
    }
  }
  return result;
}
