import type { Property, PropertyIndexEntry, PropertySummary, TransactionType } from './types';
import type { CatalogScope, FilterableProperty, PropertyFilters } from './filters';

export interface PropertyPage {
  items: PropertySummary[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
}

/**
 * Data access contract used by every page. The current implementation reads
 * local fixtures (src/data/repository.ts); a database or CMS adapter only has
 * to implement this interface.
 */
export interface PropertyRepository {
  list(scope: CatalogScope, filters: PropertyFilters, pageSize?: number): Promise<PropertyPage>;
  /** Minimal filterable fields of every listed property (search options and live counts). */
  listFilterIndex(): Promise<FilterableProperty[]>;
  getBySlug(slug: string): Promise<Property | null>;
  listSlugs(): Promise<string[]>;
  listFeatured(limit: number): Promise<PropertySummary[]>;
  /** Newest listed properties by publication date, skipping `excludeIds` (e.g. ones already shown as featured). */
  listLatest(limit: number, excludeIds?: string[]): Promise<PropertySummary[]>;
  listRelated(property: Property, limit: number): Promise<PropertySummary[]>;
  listByIds(ids: string[]): Promise<PropertySummary[]>;
  countByCity(transaction?: TransactionType): Promise<Record<string, number>>;
  countByTransaction(): Promise<Record<TransactionType, number>>;
}

/** Puni oglas → lagan zapis za liste. Izostavlja ključeve bez vrijednosti (isti oblik kao Property). */
export function toIndexEntry(property: Property): PropertyIndexEntry {
  const { amenities, furnishing, floor, featured } = property;
  return {
    ...toSummary(property),
    amenities,
    ...(furnishing === undefined ? {} : { furnishing }),
    ...(floor === undefined ? {} : { floor }),
    ...(featured === undefined ? {} : { featured }),
  };
}

export function toSummary(source: Property | PropertyIndexEntry): PropertySummary {
  const cover = 'images' in source ? (source.images[0] ?? null) : source.cover;
  const imageCount = 'images' in source ? source.images.length : source.imageCount;
  return {
    id: source.id,
    slug: source.slug,
    isDemo: source.isDemo,
    status: source.status,
    transaction: source.transaction,
    kind: source.kind,
    structure: source.structure,
    title: source.title,
    price: source.price,
    location: source.location,
    area: source.area,
    bedrooms: source.bedrooms,
    bathrooms: source.bathrooms,
    publishedAt: source.publishedAt,
    cover,
    imageCount,
  };
}
