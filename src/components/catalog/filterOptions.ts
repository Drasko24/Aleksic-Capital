import { getCity } from '@/data/locations';
import { messages } from '@/i18n';
import { formatNumber } from '@/lib/format';
import type { SearchFacets } from '@/lib/properties/facets';
import {
  AMENITY_FILTER_SLUGS,
  FURNISHING_SLUGS,
  STRUCTURE_SLUGS,
  type AmenityFilter,
  type CatalogScope,
  type PropertyFilters,
} from '@/lib/properties/filters';
import type { Furnishing, PropertyKind, Structure } from '@/lib/properties/types';

/** Option lists for the catalog filters — derived from configuration and actual listings. */

export interface Option<T extends string | number = string> {
  value: T;
  label: string;
}

/** Samo gradovi koji imaju objavljene oglase; novi grad se pojavljuje čim dobije prvi oglas. */
export const cityOptions = (facets: Pick<SearchFacets, 'cities'>): Option[] => facets.cities.map((id) => ({ value: id, label: getCity(id)?.name ?? id }));

export const districtOptions = (facets: SearchFacets, city?: string): Option[] =>
  city ? (facets.districtsByCity[city] ?? []).map((d) => ({ value: d, label: d })) : [];

export const kindOptions = (facets: SearchFacets): Option<PropertyKind>[] =>
  facets.kinds.map((k) => ({ value: k, label: messages.kind[k] }));

export const structureOptions: Option<Structure>[] = (Object.keys(STRUCTURE_SLUGS) as Structure[]).map((s) => ({
  value: s,
  label: messages.structure[s],
}));

export const furnishingOptions: Option<Furnishing>[] = (Object.keys(FURNISHING_SLUGS) as Furnishing[]).map((f) => ({
  value: f,
  label: messages.furnishing[f],
}));

/** "1+", "2+" … up to the highest bathroom count present in the data. */
export const bathroomOptions = (facets: SearchFacets): Option<number>[] =>
  Array.from({ length: Math.max(0, facets.maxBathrooms) }, (_, i) => ({ value: i + 1, label: `${i + 1}+` }));

export const amenityLabels: Record<AmenityFilter, string> = {
  terrace: 'Terasa ili balkon',
  'sea-view': messages.amenity['sea-view'],
  elevator: messages.amenity.elevator,
  parking: 'Parking ili garaža',
  'new-build': messages.amenity['new-build'],
};

export const amenityOptions: Option<AmenityFilter>[] = (Object.keys(AMENITY_FILTER_SLUGS) as AmenityFilter[]).map(
  (a) => ({ value: a, label: amenityLabels[a] }),
);

export const priceUnit = (scope: CatalogScope) => (scope === 'rent' ? '€/mj.' : '€');

const range = (min: number | undefined, max: number | undefined, unit: string, format = formatNumber) => {
  if (min !== undefined && max !== undefined) return `${format(min)}–${format(max)} ${unit}`;
  if (min !== undefined) return `od ${format(min)} ${unit}`;
  return `do ${format(max!)} ${unit}`;
};

const floorText = (n: number) => (n === 0 ? 'prizemlja' : `${n}.`);

export interface ActiveFilter {
  key: string;
  label: string;
  /** Changes that remove this filter. */
  clear: Partial<PropertyFilters>;
}

/** Human-readable list of applied filters, each removable on its own. */
export function describeActiveFilters(filters: PropertyFilters, scope: CatalogScope, facets?: Pick<SearchFacets, 'cities'>): ActiveFilter[] {
  const list: ActiveFilter[] = [];
  // Jedini grad sa oglasima je podrazumijevan, pa nije "aktivan filter" koji se može ukloniti.
  if (filters.city && !(facets && facets.cities.length === 1)) {
    list.push({
      key: 'city',
      label: getCity(filters.city)?.name ?? filters.city,
      clear: { city: undefined, district: undefined },
    });
  }
  if (filters.district) list.push({ key: 'district', label: filters.district, clear: { district: undefined } });
  if (filters.propertyType) {
    list.push({
      key: 'propertyType',
      label: messages.propertyType[filters.propertyType],
      clear: { propertyType: undefined },
    });
  }
  if (filters.kind) list.push({ key: 'kind', label: messages.kind[filters.kind], clear: { kind: undefined } });
  if (scope !== 'all' && (filters.priceMin || filters.priceMax)) {
    list.push({
      key: 'price',
      label: range(filters.priceMin, filters.priceMax, priceUnit(scope)),
      clear: { priceMin: undefined, priceMax: undefined },
    });
  }
  if (filters.areaMin || filters.areaMax) {
    list.push({ key: 'area', label: range(filters.areaMin, filters.areaMax, 'm²'), clear: { areaMin: undefined, areaMax: undefined } });
  }
  for (const structure of filters.structures) {
    list.push({
      key: `structure-${structure}`,
      label: messages.structure[structure],
      clear: { structures: filters.structures.filter((x) => x !== structure) },
    });
  }
  if (filters.furnishing) {
    list.push({ key: 'furnishing', label: messages.furnishing[filters.furnishing], clear: { furnishing: undefined } });
  }
  if (filters.floorMin !== undefined || filters.floorMax !== undefined) {
    const { floorMin: a, floorMax: b } = filters;
    const label =
      a !== undefined && b !== undefined
        ? `Sprat ${a === 0 ? 'P' : a}–${b === 0 ? 'P' : b}`
        : a !== undefined
          ? `Sprat od ${floorText(a)}`
          : `Sprat do ${floorText(b!)}`;
    list.push({ key: 'floor', label, clear: { floorMin: undefined, floorMax: undefined } });
  }
  if (filters.bathroomsMin) {
    list.push({ key: 'bathrooms', label: `Kupatila: ${filters.bathroomsMin}+`, clear: { bathroomsMin: undefined } });
  }
  for (const a of filters.amenities) {
    list.push({ key: `amenity-${a}`, label: amenityLabels[a], clear: { amenities: filters.amenities.filter((x) => x !== a) } });
  }
  return list;
}
