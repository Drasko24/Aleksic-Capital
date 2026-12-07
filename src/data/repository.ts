import 'server-only';

import { CATALOG_PAGE_SIZE } from '@/lib/properties/list-repository';
import type { PropertyRepository } from '@/lib/properties/repository';
import { cachedPropertyRepository } from './cached-repository';

export { CATALOG_PAGE_SIZE };

/**
 * Javni repozitorij: PostgreSQL uz Data Cache (src/data/cached-repository.ts). Fixture repozitorij
 * (src/data/fixtures) ostaje samo kao izvor seed-a i referenca za contract test.
 */
export const propertyRepository: PropertyRepository = cachedPropertyRepository;
