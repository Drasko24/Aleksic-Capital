import { filtersForScope, matchesFilters, matchesScope, sortProperties } from './filters';
import { toSummary, type PropertyRepository } from './repository';
import type { Property } from './types';

export const CATALOG_PAGE_SIZE = 9;

/** Sold/rented listings stay reachable by URL but are excluded from discovery lists. */
const isListed = (p: Property) => p.status === 'available' || p.status === 'reserved';

/**
 * Filtering, sorting and paging as plain JS over whatever `load` returns (plan §2.1).
 * Used by the fixture repository and by the database repository, so both behave identically.
 * Input order matters for ties in sorting; sources must return a stable order.
 */
export function createListRepository(load: () => Promise<Property[]> | Property[]): PropertyRepository {
  return {
    async list(scope, filters, pageSize = CATALOG_PAGE_SIZE) {
      const applied = filtersForScope(filters, scope);
      const matching = sortProperties(
        (await load()).filter((p) => isListed(p) && matchesScope(p, scope) && matchesFilters(p, applied)),
        filters.sort,
      );
      const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
      const page = Math.min(Math.max(1, filters.page), pageCount);
      return {
        items: matching.slice((page - 1) * pageSize, page * pageSize).map(toSummary),
        total: matching.length,
        page,
        pageCount,
        pageSize,
      };
    },

    async listFilterIndex() {
      return (await load())
        .filter(isListed)
        .map(({ transaction, location, kind, structure, price, area, furnishing, amenities, floor, bathrooms }) => ({
          transaction,
          location,
          kind,
          structure,
          price,
          area,
          furnishing,
          amenities,
          floor,
          bathrooms,
        }));
    },

    async getBySlug(slug) {
      return (await load()).find((p) => p.slug === slug) ?? null;
    },

    async listSlugs() {
      return (await load()).map((p) => p.slug);
    },

    async listFeatured(limit) {
      const listed = (await load()).filter(isListed);
      const featured = sortProperties(listed.filter((p) => p.featured), 'newest');
      const rest = sortProperties(listed.filter((p) => !p.featured), 'newest');
      return [...featured, ...rest].slice(0, limit).map(toSummary);
    },

    async listLatest(limit, excludeIds = []) {
      const listed = (await load()).filter((p) => isListed(p) && !excludeIds.includes(p.id));
      return sortProperties(listed, 'newest').slice(0, limit).map(toSummary);
    },

    async listRelated(property, limit) {
      const candidates = (await load()).filter(
        (p) => isListed(p) && p.id !== property.id && p.transaction === property.transaction,
      );
      const score = (p: Property) =>
        (p.location.city === property.location.city ? 2 : 0) + (p.structure === property.structure ? 1 : 0);
      return candidates
        .sort((a, b) => score(b) - score(a) || b.publishedAt.localeCompare(a.publishedAt))
        .slice(0, limit)
        .map(toSummary);
    },

    async listByIds(ids) {
      const byId = new Map((await load()).map((p) => [p.id, p]));
      return ids.map((id) => byId.get(id)).filter((p): p is Property => Boolean(p)).map(toSummary);
    },

    async countByCity(transaction) {
      const counts: Record<string, number> = {};
      for (const p of (await load()).filter((p) => isListed(p) && (!transaction || p.transaction === transaction))) {
        counts[p.location.city] = (counts[p.location.city] ?? 0) + 1;
      }
      return counts;
    },

    async countByTransaction() {
      const counts = { sale: 0, rent: 0 };
      for (const p of (await load()).filter(isListed)) counts[p.transaction] += 1;
      return counts;
    },
  };
}
