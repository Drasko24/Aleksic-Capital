import 'server-only';
import { unstable_cache } from 'next/cache';
import { getDb } from '@/lib/server/db';
import { cacheNamespace } from '@/lib/server/cache-namespace';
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
// Ključevi sadrže identitet baze (cache-namespace.ts): keš jedne baze se nikad ne servira za drugu.
export async function getPublishedIndex(): Promise<PropertyIndexEntry[]> {
  const ns = await cacheNamespace();
  return unstable_cache((): Promise<PropertyIndexEntry[]> => listPublishedIndex(getDb(), publicQueryOptions), ['published-index', ns], {
    tags: [CATALOG_TAG],
  })();
}

async function getCachedProperty(slug: string): Promise<Property | null> {
  const ns = await cacheNamespace();
  return unstable_cache(() => getPublishedPropertyBySlug(getDb(), publicQueryOptions, slug), ['property-by-slug', ns, slug], {
    tags: [propertyTag(slug)],
  })();
}

export const cachedPropertyRepository: PropertyRepository = {
  ...createListRepository(getPublishedIndex),
  async getBySlug(slug) {
    const known = (await getPublishedIndex()).some((p) => p.slug === slug);
    return known ? getCachedProperty(slug) : null;
  },
};
