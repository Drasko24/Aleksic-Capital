import 'server-only';
import { agency } from '@/config/agency';
import { getDb } from '@/lib/server/db';
import { createListRepository } from '@/lib/properties/list-repository';
import { toSummary, type PropertyRepository } from '@/lib/properties/repository';
import type { Property } from '@/lib/properties/types';
import {
  getPublishedPropertyBySlug,
  listPublishedProperties,
  listPublishedPropertiesByIds,
  listPublishedSlugs,
  type Db,
  type PublicQueryOptions,
} from './public-queries';

/**
 * Isti `PropertyRepository` ugovor kao fixture repozitorij; filtriranje i sortiranje je zajednički JS (§2.1).
 * Pojedinačni pristupi (slug, ID-jevi, slug lista) idu ciljanim upitima. Faza 3 dodaje keš iznad ovoga.
 */
export function createDbPropertyRepository(db: () => Db, opts: PublicQueryOptions): PropertyRepository {
  const base = createListRepository(() => listPublishedProperties(db(), opts));
  return {
    ...base,
    getBySlug: (slug) => getPublishedPropertyBySlug(db(), opts, slug),
    listSlugs: () => listPublishedSlugs(db(), opts),
    async listByIds(ids) {
      const byId = new Map((await listPublishedPropertiesByIds(db(), opts, ids)).map((p) => [p.id, p]));
      return ids.map((id) => byId.get(id)).filter((p): p is Property => Boolean(p)).map(toSummary);
    },
  };
}

export const dbPropertyRepository: PropertyRepository = createDbPropertyRepository(() => getDb(), {
  includeDemo: agency.demoMode,
});
