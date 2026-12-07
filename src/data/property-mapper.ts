import { z } from 'zod';
import type { property as propertyTable, propertyImage as imageTable } from '@/db/schema';
import type { AmenityId, Property, PropertyImage } from '@/lib/properties/types';

export type PropertyRow = typeof propertyTable.$inferSelect;
export type ImageRow = typeof imageTable.$inferSelect;

const NearbySchema = z.array(
  z.object({
    kind: z.enum(['school', 'supermarket', 'service']),
    name: z.string().min(1),
    distanceM: z.number().int().nonnegative(),
  }),
);

/** Javni URL osnove fotografije; varijante su `<src>-<w>.webp` (bira ih loader, faza 3). */
export const mediaSrc = (storageKey: string) => `/media/${storageKey}`;

/** Cijene su u bazi u centima; javni model ima cijele eure. Ne-cijeli eur znači pokvaren zapis. */
export function centsToEuro(cents: number): number {
  if (!Number.isSafeInteger(cents) || cents % 100 !== 0) {
    throw new Error(`Cijena ${cents} ct nije cijeli iznos u eurima`);
  }
  return cents / 100;
}

export function euroToCents(euro: number): number {
  if (!Number.isSafeInteger(euro) || euro < 0) throw new Error(`Iznos ${euro} € nije cijeli nenegativan broj eura`);
  return euro * 100;
}

/** null → izostavljen ključ (ne `undefined` vrijednost), da JSON serijalizacija i fixture oblik budu isti. */
function opt<K extends string, V>(key: K, value: V | null | undefined): { [P in K]?: V } {
  return value === null || value === undefined ? {} : ({ [key]: value } as { [P in K]: V });
}

export function imageRowToImage(row: ImageRow): PropertyImage {
  return {
    src: mediaSrc(row.storageKey),
    width: row.width,
    height: row.height,
    alt: row.alt,
    ...opt('credit', row.credit),
    illustrative: row.illustrative,
  };
}

/** `publishedAt` je datum (YYYY-MM-DD, UTC), kao u fixture-ima; sortiranje „najnovije“ radi nad tim stringom. */
export function rowToProperty(row: PropertyRow, images: ImageRow[]): Property {
  if (!row.publishedAt) throw new Error(`Objavljen oglas ${row.id} nema published_at`);
  const nearby = NearbySchema.parse(row.nearby);
  return {
    id: row.id,
    slug: row.slug,
    ...opt('reference', row.reference),
    isDemo: row.isDemo,
    status: row.availability,
    transaction: row.transaction,
    kind: row.kind,
    structure: row.structure,
    title: row.title,
    summary: row.summary,
    description: row.description,
    price:
      row.priceCents === null
        ? null
        : {
            amount: centsToEuro(row.priceCents),
            currency: 'EUR',
            ...(row.transaction === 'rent' ? { period: 'month' as const } : {}),
            ...(row.priceNegotiable ? { negotiable: true } : {}),
          },
    location: {
      city: row.city,
      ...opt('district', row.district),
      ...opt('note', row.locationNote),
      ...opt('distanceToCenterM', row.distanceToCenterM),
      ...(nearby.length ? { nearby } : {}),
    },
    area: row.area,
    ...opt('terraceArea', row.terraceArea),
    ...opt('bedrooms', row.bedrooms),
    ...opt('bathrooms', row.bathrooms),
    ...opt('floor', row.floor),
    ...opt('totalFloors', row.totalFloors),
    ...opt('yearBuilt', row.yearBuilt),
    ...opt('furnishing', row.furnishing),
    ...opt('heating', row.heating),
    ...opt('orientation', row.orientation),
    ...opt('joinery', row.joinery),
    ...opt('energyClass', row.energyClass),
    ...opt('parkingSpaces', row.parkingSpaces),
    ...(row.depositCents === null ? {} : { deposit: centsToEuro(row.depositCents) }),
    ...opt('availableFrom', row.availableFrom),
    ...opt('minimumLeaseMonths', row.minimumLeaseMonths),
    amenities: row.amenities as AmenityId[],
    images: [...images].sort((a, b) => a.position - b.position).map(imageRowToImage),
    ...opt('agentSlug', row.agentSlug),
    ...(row.featured ? { featured: true } : {}),
    publishedAt: row.publishedAt.toISOString().slice(0, 10),
  };
}
