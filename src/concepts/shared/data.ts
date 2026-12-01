import { propertyRepository } from '@/data/repository';
import { DEFAULT_SORT } from '@/lib/properties/filters';
import type { PropertySummary, Structure, TransactionType } from '@/lib/properties/types';

/** Minimal listing index used for live result counts in concept search UIs. */
export interface SearchIndexEntry {
  transaction: TransactionType;
  city: string;
  structure: Structure;
  price: number | null;
}

export interface ConceptData {
  featured: PropertySummary[];
  saleCounts: Record<string, number>;
  totals: Record<TransactionType, number>;
  index: SearchIndexEntry[];
}

export async function getConceptData(): Promise<ConceptData> {
  const all = { amenities: [], sort: DEFAULT_SORT, page: 1 } as const;
  const [featured, saleCounts, totals, sale, rent] = await Promise.all([
    propertyRepository.listFeatured(6),
    propertyRepository.countByCity('sale'),
    propertyRepository.countByTransaction(),
    propertyRepository.list('sale', { ...all, amenities: [] }, 1000),
    propertyRepository.list('rent', { ...all, amenities: [] }, 1000),
  ]);
  const index = [...sale.items, ...rent.items].map((p) => ({
    transaction: p.transaction,
    city: p.location.city,
    structure: p.structure,
    price: p.price?.amount ?? null,
  }));
  return { featured, saleCounts, totals, index };
}

export function countMatches(
  index: SearchIndexEntry[],
  query: { transaction: TransactionType; city?: string; structure?: Structure; priceMax?: number },
): number {
  return index.filter(
    (p) =>
      p.transaction === query.transaction &&
      (!query.city || p.city === query.city) &&
      (!query.structure || p.structure === query.structure) &&
      (!query.priceMax || (p.price !== null && p.price <= query.priceMax)),
  ).length;
}
