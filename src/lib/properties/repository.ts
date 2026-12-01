import type { Property, PropertySummary, TransactionType } from './types';
import type { PropertyFilters } from './filters';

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
  list(transaction: TransactionType, filters: PropertyFilters, pageSize?: number): Promise<PropertyPage>;
  getBySlug(slug: string): Promise<Property | null>;
  listSlugs(): Promise<string[]>;
  listFeatured(limit: number): Promise<PropertySummary[]>;
  listRelated(property: Property, limit: number): Promise<PropertySummary[]>;
  listByIds(ids: string[]): Promise<PropertySummary[]>;
  countByCity(transaction?: TransactionType): Promise<Record<string, number>>;
  countByTransaction(): Promise<Record<TransactionType, number>>;
}

export function toSummary(property: Property): PropertySummary {
  return {
    id: property.id,
    slug: property.slug,
    isDemo: property.isDemo,
    status: property.status,
    transaction: property.transaction,
    kind: property.kind,
    structure: property.structure,
    title: property.title,
    price: property.price,
    location: property.location,
    area: property.area,
    bedrooms: property.bedrooms,
    bathrooms: property.bathrooms,
    publishedAt: property.publishedAt,
    cover: property.images[0] ?? null,
    imageCount: property.images.length,
  };
}
