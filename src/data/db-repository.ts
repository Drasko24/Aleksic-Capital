import 'server-only';
import { agency } from '@/config/agency';
import { getDb } from '@/lib/server/db';
import { createListRepository } from '@/lib/properties/list-repository';
import type { PropertyRepository } from '@/lib/properties/repository';
import { getPublishedPropertyBySlug, listPublishedIndex, listPublishedSlugs, type Db, type PublicQueryOptions } from './public-queries';

/**
 * Isti `PropertyRepository` ugovor kao fixture repozitorij; filtriranje i sortiranje je zajednički JS (§2.1)
 * nad lakim indeksom. Bez keša: koristi se u testovima i kao izvor za keširani repozitorij (cached-repository.ts).
 */
export function createDbPropertyRepository(db: () => Db, opts: PublicQueryOptions): PropertyRepository {
  return {
    ...createListRepository(() => listPublishedIndex(db(), opts)),
    getBySlug: (slug) => getPublishedPropertyBySlug(db(), opts, slug),
    listSlugs: () => listPublishedSlugs(db(), opts),
  };
}

export const publicQueryOptions: PublicQueryOptions = { includeDemo: agency.demoMode };

export const dbPropertyRepository: PropertyRepository = createDbPropertyRepository(() => getDb(), publicQueryOptions);
