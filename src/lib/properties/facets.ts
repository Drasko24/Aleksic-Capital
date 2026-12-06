import type { FilterableProperty } from './filters';
import type { PropertyKind } from './types';

export interface SearchFacets {
  /** Neighbourhoods present in the data, per city id, sorted alphabetically. */
  districtsByCity: Record<string, string[]>;
  /** Property kinds present in the data, in display order. */
  kinds: PropertyKind[];
  /** Highest known floor (for floor range options). */
  maxFloor: number;
  /** Highest bathroom count present. */
  maxBathrooms: number;
}

const KIND_ORDER: PropertyKind[] = ['apartment', 'studio', 'penthouse', 'duplex', 'house', 'commercial', 'land'];
const collator = new Intl.Collator('sr-Latn-ME');

/** Derives filter options from actual listings — never offers an option no listing has. */
export function buildFacets(items: readonly FilterableProperty[]): SearchFacets {
  const districts: Record<string, Set<string>> = {};
  const kinds = new Set<PropertyKind>();
  let maxFloor = 0;
  let maxBathrooms = 0;
  for (const item of items) {
    if (item.location.district) (districts[item.location.city] ??= new Set()).add(item.location.district);
    kinds.add(item.kind);
    maxFloor = Math.max(maxFloor, item.floor ?? 0);
    maxBathrooms = Math.max(maxBathrooms, item.bathrooms ?? 0);
  }
  return {
    districtsByCity: Object.fromEntries(
      Object.entries(districts).map(([city, set]) => [city, [...set].sort(collator.compare)]),
    ),
    kinds: KIND_ORDER.filter((k) => kinds.has(k)),
    maxFloor,
    maxBathrooms,
  };
}
