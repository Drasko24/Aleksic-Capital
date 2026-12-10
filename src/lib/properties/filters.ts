import type { AmenityId, Furnishing, Property, PropertyKind, PropertyType, Structure, TransactionType } from './types';

/**
 * Catalog filter state. Serialised to URL search params so that every
 * filtered/sorted view is shareable, bookmarkable and server-rendered.
 */
export interface PropertyFilters {
  city?: string;
  /** Neighbourhood within the selected city (ignored without a city). */
  district?: string;
  kind?: PropertyKind;
  /** Broad category (Stan, Kuća, Poslovni prostor, Plac); independent of `structure`. */
  propertyType?: PropertyType;
  /** Room structures, combined with OR. Not applicable to land. */
  structures: Structure[];
  priceMin?: number;
  priceMax?: number;
  areaMin?: number;
  areaMax?: number;
  furnishing?: Furnishing;
  floorMin?: number;
  floorMax?: number;
  bathroomsMin?: number;
  amenities: AmenityFilter[];
  sort: SortOption;
  page: number;
}

/**
 * Which listings a catalog view covers. `all` mixes sales and monthly rentals,
 * so price filters are not applied there (the two price scales are not comparable).
 */
export type CatalogScope = TransactionType | 'all';

export type SortOption = 'newest' | 'price-asc' | 'price-desc' | 'area-desc';
export type AmenityFilter = 'terrace' | 'sea-view' | 'elevator' | 'parking' | 'new-build';

/* URL vocabulary (Montenegrin, Latin script) ------------------------------ */

export const PARAM = {
  transaction: 'transakcija',
  city: 'grad',
  district: 'naselje',
  kind: 'tip',
  propertyType: 'vrsta',
  structure: 'struktura',
  priceMin: 'cijenaOd',
  priceMax: 'cijenaDo',
  areaMin: 'povrsinaOd',
  areaMax: 'povrsinaDo',
  furnishing: 'namjestenost',
  floorMin: 'spratOd',
  floorMax: 'spratDo',
  bathroomsMin: 'kupatila',
  amenities: 'pogodnosti',
  sort: 'sortiranje',
  page: 'strana',
} as const;

export const STRUCTURE_SLUGS: Record<Structure, string> = {
  studio: 'garsonjera',
  'one-bedroom': 'jednosoban',
  'two-bedroom': 'dvosoban',
  'three-bedroom': 'trosoban',
  'four-plus': 'cetvorosoban',
};

export const KIND_SLUGS: Record<PropertyKind, string> = {
  apartment: 'stan',
  studio: 'garsonjera',
  penthouse: 'penthouse',
  duplex: 'dupleks',
  house: 'kuca',
  commercial: 'poslovni-prostor',
  land: 'plac',
};

export const PROPERTY_TYPE_SLUGS: Record<PropertyType, string> = {
  apartment: 'stan',
  house: 'kuca',
  commercial: 'poslovni-prostor',
  land: 'plac',
};

/** Which property kinds belong to each broad type. */
export const KINDS_BY_TYPE: Record<PropertyType, PropertyKind[]> = {
  apartment: ['apartment', 'studio', 'penthouse', 'duplex'],
  house: ['house'],
  commercial: ['commercial'],
  land: ['land'],
};

/** Room structure applies to everything except land (plots have no rooms). */
export const typeHasStructure = (type: PropertyType | undefined): boolean => typeSupports(type, 'structure');

/** Filter groups that only make sense for some property types. Plots have no rooms, floors or fit-out. */
export type TypeFeature = 'structure' | 'floor' | 'furnishing' | 'bathrooms' | 'amenities';

export function typeSupports(type: PropertyType | undefined, feature: TypeFeature): boolean {
  if (type === 'land') return false;
  if (type === 'house' && feature === 'floor') return false;
  return true;
}

/** Clears filters that do not apply to the selected property type (e.g. rooms for a plot). */
export function dropInapplicable<T extends Pick<PropertyFilters, 'propertyType' | 'structures' | 'floorMin' | 'floorMax' | 'furnishing' | 'bathroomsMin' | 'amenities' | 'kind'>>(
  filters: T,
): T {
  const type = filters.propertyType;
  const next = { ...filters };
  if (!typeSupports(type, 'structure')) next.structures = [];
  if (!typeSupports(type, 'floor')) {
    next.floorMin = undefined;
    next.floorMax = undefined;
    if (next.kind === 'penthouse') next.kind = undefined;
  }
  if (!typeSupports(type, 'furnishing')) next.furnishing = undefined;
  if (!typeSupports(type, 'bathrooms')) next.bathroomsMin = undefined;
  if (!typeSupports(type, 'amenities')) next.amenities = [];
  return next;
}

export const FURNISHING_SLUGS: Record<Furnishing, string> = {
  furnished: 'namjesten',
  'semi-furnished': 'polunamjesten',
  unfurnished: 'nenamjesten',
};

export const SORT_SLUGS: Record<SortOption, string> = {
  newest: 'najnovije',
  'price-asc': 'cijena-rastuce',
  'price-desc': 'cijena-opadajuce',
  'area-desc': 'povrsina',
};

export const AMENITY_FILTER_SLUGS: Record<AmenityFilter, string> = {
  terrace: 'terasa',
  'sea-view': 'pogled-na-more',
  elevator: 'lift',
  parking: 'parking',
  'new-build': 'novogradnja',
};

/** Which property amenities satisfy each amenity filter. */
const AMENITY_FILTER_MATCHES: Record<AmenityFilter, AmenityId[]> = {
  terrace: ['terrace', 'balcony'],
  'sea-view': ['sea-view'],
  elevator: ['elevator'],
  parking: ['parking', 'garage'],
  'new-build': ['new-build'],
};

export const DEFAULT_SORT: SortOption = 'newest';

const invert = <K extends string>(record: Record<K, string>) =>
  Object.fromEntries(Object.entries(record).map(([k, v]) => [v, k])) as Record<string, K>;

const STRUCTURE_BY_SLUG = invert(STRUCTURE_SLUGS);
const KIND_BY_SLUG = invert(KIND_SLUGS);
const TYPE_BY_SLUG = invert(PROPERTY_TYPE_SLUGS);
const FURNISHING_BY_SLUG = invert(FURNISHING_SLUGS);
const SORT_BY_SLUG = invert(SORT_SLUGS);
const AMENITY_BY_SLUG = invert(AMENITY_FILTER_SLUGS);

export type SearchParamsInput =
  | URLSearchParams
  | Record<string, string | string[] | undefined>;

function readParam(params: SearchParamsInput, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

function readPositiveInt(params: SearchParamsInput, key: string): number | undefined {
  const raw = readParam(params, key);
  if (!raw) return undefined;
  const value = Number(raw.replace(/\./g, ''));
  return Number.isFinite(value) && value > 0 ? Math.round(value) : undefined;
}

/** Like readPositiveInt but accepts 0 (ground floor). */
function readNonNegativeInt(params: SearchParamsInput, key: string): number | undefined {
  const raw = readParam(params, key);
  if (!raw || !/^\d{1,3}$/.test(raw)) return undefined;
  return Number(raw);
}

/** Neighbourhood names are free text in the data; accept only plausible values. */
function readDistrict(params: SearchParamsInput): string | undefined {
  const raw = readParam(params, PARAM.district)?.trim();
  return raw && raw.length <= 60 && /^[\p{L}\p{N} .'-]+$/u.test(raw) ? raw : undefined;
}

/** Parses untrusted URL params into a validated filter object. Unknown values are ignored. */
export function parseFilters(params: SearchParamsInput, knownCities: readonly string[]): PropertyFilters {
  const city = readParam(params, PARAM.city);
  const amenities = (readParam(params, PARAM.amenities) ?? '')
    .split(',')
    .map((slug) => AMENITY_BY_SLUG[slug])
    .filter((a): a is AmenityFilter => Boolean(a));

  let priceMin = readPositiveInt(params, PARAM.priceMin);
  let priceMax = readPositiveInt(params, PARAM.priceMax);
  if (priceMin && priceMax && priceMin > priceMax) [priceMin, priceMax] = [priceMax, priceMin];
  let areaMin = readPositiveInt(params, PARAM.areaMin);
  let areaMax = readPositiveInt(params, PARAM.areaMax);
  if (areaMin && areaMax && areaMin > areaMax) [areaMin, areaMax] = [areaMax, areaMin];
  let floorMin = readNonNegativeInt(params, PARAM.floorMin);
  let floorMax = readNonNegativeInt(params, PARAM.floorMax);
  if (floorMin !== undefined && floorMax !== undefined && floorMin > floorMax) [floorMin, floorMax] = [floorMax, floorMin];
  const structures = (readParam(params, PARAM.structure) ?? '')
    .split(',')
    .map((slug) => STRUCTURE_BY_SLUG[slug])
    .filter((x): x is Structure => Boolean(x));
  const validCity = city && knownCities.includes(city) ? city : undefined;

  return {
    city: validCity,
    district: validCity ? readDistrict(params) : undefined,
    kind: KIND_BY_SLUG[readParam(params, PARAM.kind) ?? ''],
    propertyType: TYPE_BY_SLUG[readParam(params, PARAM.propertyType) ?? ''],
    structures: [...new Set(structures)],
    priceMin,
    priceMax,
    areaMin,
    areaMax,
    furnishing: FURNISHING_BY_SLUG[readParam(params, PARAM.furnishing) ?? ''],
    floorMin,
    floorMax,
    bathroomsMin: readPositiveInt(params, PARAM.bathroomsMin),
    amenities: [...new Set(amenities)],
    sort: SORT_BY_SLUG[readParam(params, PARAM.sort) ?? ''] ?? DEFAULT_SORT,
    page: readPositiveInt(params, PARAM.page) ?? 1,
  };
}

/** Serialises filters back to URL params, omitting defaults to keep URLs short. */
export function serializeFilters(filters: Partial<PropertyFilters>): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.city) params.set(PARAM.city, filters.city);
  if (filters.city && filters.district) params.set(PARAM.district, filters.district);
  if (filters.kind) params.set(PARAM.kind, KIND_SLUGS[filters.kind]);
  if (filters.propertyType) params.set(PARAM.propertyType, PROPERTY_TYPE_SLUGS[filters.propertyType]);
  if (filters.structures?.length) params.set(PARAM.structure, filters.structures.map((x) => STRUCTURE_SLUGS[x]).join(','));
  if (filters.priceMin) params.set(PARAM.priceMin, String(filters.priceMin));
  if (filters.priceMax) params.set(PARAM.priceMax, String(filters.priceMax));
  if (filters.areaMin) params.set(PARAM.areaMin, String(filters.areaMin));
  if (filters.areaMax) params.set(PARAM.areaMax, String(filters.areaMax));
  if (filters.furnishing) params.set(PARAM.furnishing, FURNISHING_SLUGS[filters.furnishing]);
  if (filters.floorMin !== undefined) params.set(PARAM.floorMin, String(filters.floorMin));
  if (filters.floorMax !== undefined) params.set(PARAM.floorMax, String(filters.floorMax));
  if (filters.bathroomsMin) params.set(PARAM.bathroomsMin, String(filters.bathroomsMin));
  if (filters.amenities?.length) {
    params.set(PARAM.amenities, filters.amenities.map((a) => AMENITY_FILTER_SLUGS[a]).join(','));
  }
  if (filters.sort && filters.sort !== DEFAULT_SORT) params.set(PARAM.sort, SORT_SLUGS[filters.sort]);
  if (filters.page && filters.page > 1) params.set(PARAM.page, String(filters.page));
  return params;
}

/** Number of active narrowing filters (sort and page excluded). */
export function countActiveFilters(filters: PropertyFilters): number {
  return (
    [filters.city, filters.district, filters.kind, filters.propertyType, filters.furnishing, filters.bathroomsMin].filter(
      Boolean,
    ).length +
    filters.structures.length +
    (filters.priceMin || filters.priceMax ? 1 : 0) +
    (filters.areaMin || filters.areaMax ? 1 : 0) +
    (filters.floorMin !== undefined || filters.floorMax !== undefined ? 1 : 0) +
    filters.amenities.length
  );
}

/** Fields the filters read; also the shape sent to the client for live result counts. */
export type FilterableProperty = Pick<
  Property,
  'transaction' | 'location' | 'kind' | 'structure' | 'price' | 'area' | 'furnishing' | 'amenities' | 'floor' | 'bathrooms'
>;

/** Removes filters that do not apply to a scope (price ranges in the mixed `all` view). */
export function filtersForScope(filters: PropertyFilters, scope: CatalogScope): PropertyFilters {
  return scope === 'all' ? { ...filters, priceMin: undefined, priceMax: undefined } : filters;
}

export function matchesScope(property: Pick<Property, 'transaction'>, scope: CatalogScope): boolean {
  return scope === 'all' || property.transaction === scope;
}

export function matchesFilters(property: Omit<FilterableProperty, 'transaction'>, rawFilters: PropertyFilters): boolean {
  const filters = dropInapplicable(rawFilters);
  if (filters.city && property.location.city !== filters.city) return false;
  if (filters.city && filters.district && property.location.district !== filters.district) return false;
  if (filters.kind && property.kind !== filters.kind) return false;
  if (filters.propertyType && !KINDS_BY_TYPE[filters.propertyType].includes(property.kind)) return false;
  if (typeHasStructure(filters.propertyType) && filters.structures.length && !filters.structures.includes(property.structure)) {
    return false;
  }
  if (filters.furnishing && property.furnishing !== filters.furnishing) return false;
  if (filters.bathroomsMin && (property.bathrooms ?? 0) < filters.bathroomsMin) return false;
  if (filters.floorMin !== undefined || filters.floorMax !== undefined) {
    // Unknown floor cannot satisfy a floor range.
    if (property.floor === undefined) return false;
    if (filters.floorMin !== undefined && property.floor < filters.floorMin) return false;
    if (filters.floorMax !== undefined && property.floor > filters.floorMax) return false;
  }
  if (filters.priceMin || filters.priceMax) {
    // Listings with "price on request" cannot satisfy a price range.
    if (!property.price) return false;
    if (filters.priceMin && property.price.amount < filters.priceMin) return false;
    if (filters.priceMax && property.price.amount > filters.priceMax) return false;
  }
  if (filters.areaMin && property.area < filters.areaMin) return false;
  if (filters.areaMax && property.area > filters.areaMax) return false;
  for (const amenity of filters.amenities) {
    if (!AMENITY_FILTER_MATCHES[amenity].some((a) => property.amenities.includes(a))) return false;
  }
  return true;
}

export function sortProperties<T extends Pick<Property, 'price' | 'area' | 'publishedAt'>>(
  items: T[],
  sort: SortOption,
): T[] {
  const priceOf = (p: T, fallback: number) => p.price?.amount ?? fallback;
  const sorted = [...items];
  switch (sort) {
    case 'price-asc':
      return sorted.sort((a, b) => priceOf(a, Infinity) - priceOf(b, Infinity));
    case 'price-desc':
      return sorted.sort((a, b) => priceOf(b, -Infinity) - priceOf(a, -Infinity));
    case 'area-desc':
      return sorted.sort((a, b) => b.area - a.area);
    case 'newest':
    default:
      return sorted.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }
}

export function transactionPath(transaction: TransactionType): '/prodaja' | '/izdavanje' {
  return transaction === 'sale' ? '/prodaja' : '/izdavanje';
}

/** Catalog route for a scope: `/nekretnine` lists sales and rentals together. */
export function scopePath(scope: CatalogScope): '/nekretnine' | '/prodaja' | '/izdavanje' {
  return scope === 'all' ? '/nekretnine' : transactionPath(scope);
}

/** Catalog URL for a scope with the given filters (price dropped for `all`). */
export function catalogHref(scope: CatalogScope, filters: Partial<PropertyFilters>): string {
  const effective = scope === 'all' ? { ...filters, priceMin: undefined, priceMax: undefined } : filters;
  const query = serializeFilters(effective).toString();
  return query ? `${scopePath(scope)}?${query}` : scopePath(scope);
}
