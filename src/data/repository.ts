import 'server-only';

import { agency } from '@/config/agency';
import { createListRepository, CATALOG_PAGE_SIZE } from '@/lib/properties/list-repository';
import type { PropertyRepository } from '@/lib/properties/repository';
import type { Property } from '@/lib/properties/types';
import { demoProperties } from './fixtures/properties';
import { realProperties } from './listings';

export { CATALOG_PAGE_SIZE };

/** Listings visible on the public site: real listings first, demos while demo mode is on. */
function allListings(): Property[] {
  return [...realProperties, ...(agency.demoMode ? demoProperties : [])];
}

/** Local fixture repository. The database implementation is src/data/db-repository.ts (same interface). */
export const propertyRepository: PropertyRepository = createListRepository(allListings);
