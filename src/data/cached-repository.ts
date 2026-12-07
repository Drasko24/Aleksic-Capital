import 'server-only';
import { unstable_cache } from 'next/cache';
import { getDb } from '@/lib/server/db';
import { CATALOG_TAG, propertyTag } from '@/lib/server/cache-tags';
import { createListRepository } from '@/lib/properties/list-repository';
import type { PropertyRepository } from '@/lib/properties/repository';
import type { Property, PropertyIndexEntry } from '@/lib/properties/types';
import { publicQueryOptions } from './db-repository';
import { getPublishedPropertyBySlug, listPublishedIndex } from './public-queries';

/**
 * Javni repozitorij iznad baze s Data Cache-om (plan §8). Svi upiti idu kroz lagan indeks
 * (`getPublishedIndex`, tag `catalog`); detalj je zaseban upit po slugu (tag `property:<slug>`).
 * Keš se ne puni nepostojećim slugovima: slug se prvo provjeri u indeksu.
 * Vrijednosti su JSON (Date je već string u mapperu).
 */
export const getPublishedIndex = unstable_cache(
  (): Promise<PropertyIndexEntry[]> => listPublishedIndex(getDb(), publicQueryOptions),
  ['published-index'],
  { tags: [CATALOG_TAG] },
);

const getCachedProperty = (slug: string): Promise<Property | null> =>
  unstable_cache(() => getPublishedPropertyBySlug(getDb(), publicQueryOptions, slug), ['property-by-slug', slug], {
    tags: [propertyTag(slug)],
  })();

export const cachedPropertyRepository: PropertyRepository = {
  ...createListRepository(getPublishedIndex),
  async getBySlug(slug) {
    const known = (await getPublishedIndex()).some((p) => p.slug === slug);
    return known ? getCachedProperty(slug) : null;
  },
};
