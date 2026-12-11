/**
 * Typed property model.
 *
 * Designed so that a real listing can be added without UI changes:
 * every characteristic that may be unknown is optional and the UI omits it
 * when absent (never renders placeholders such as "—" for missing facts).
 */

export type TransactionType = 'sale' | 'rent';

export type PropertyKind = 'apartment' | 'studio' | 'penthouse' | 'duplex' | 'house' | 'commercial' | 'land';

/** Broad property category used by the homepage search; groups the finer-grained `PropertyKind`s. */
export type PropertyType = 'apartment' | 'house' | 'commercial' | 'land';

/** Montenegrin market apartment structure (garsonjera, jednosoban, dvosoban…). */
export type Structure = 'studio' | 'one-bedroom' | 'two-bedroom' | 'three-bedroom' | 'four-plus';

export type Furnishing = 'furnished' | 'semi-furnished' | 'unfurnished';

export type ListingStatus = 'available' | 'reserved' | 'sold' | 'rented';

export type AmenityId =
  | 'terrace'
  | 'balcony'
  | 'sea-view'
  | 'elevator'
  | 'parking'
  | 'garage'
  | 'air-conditioning'
  | 'central-heating'
  | 'underfloor-heating'
  | 'storage'
  | 'new-build'
  | 'pets-allowed'
  | 'near-beach'
  | 'video-surveillance';

/** City identifiers are defined in src/data/locations.ts. */
export type CityId = string;

export interface PropertyImage {
  /** Path under /public, e.g. /images/properties/demo-01/01.webp */
  src: string;
  width: number;
  height: number;
  /** Meaningful alternative text in Montenegrin. */
  alt: string;
  /** Tiny WebP data URL (~16 px) shown blurred until the photograph loads. Absent until backfilled. */
  blurDataURL?: string;
  /** Optional photo credit (required for some licenses). */
  credit?: string;
  /**
   * True when the image is a stock/illustrative photo rather than a photo
   * of the actual property. Drives the "ilustrativna fotografija" notice.
   */
  illustrative?: boolean;
}

export interface Price {
  /** Amount in whole euros. */
  amount: number;
  currency: 'EUR';
  /** Rentals are priced per month. */
  period?: 'month';
  negotiable?: boolean;
}

export interface PropertyLocation {
  city: CityId;
  /** Neighbourhood / part of town, e.g. "Preko Morače". */
  district?: string;
  /** Optional free text, e.g. "300 m od plaže". Never a fabricated street address. */
  note?: string;
  /** Straight-line or driving distance to the city centre, in metres. Only when verified. */
  distanceToCenterM?: number;
  /** Verified nearby places; shown in "Lokacija i okruženje". Never invented. */
  nearby?: NearbyPlace[];
}

export type NearbyKind = 'school' | 'supermarket' | 'service';

export interface NearbyPlace {
  kind: NearbyKind;
  name: string;
  /** Distance in metres. */
  distanceM: number;
}

export interface Property {
  id: string;
  /** URL segment: /nekretnine/[slug] */
  slug: string;
  /** Agency reference number when supplied by the client. */
  reference?: string;
  /** Marks demonstration fixtures. Real listings must set this to false. */
  isDemo: boolean;
  status: ListingStatus;
  transaction: TransactionType;
  kind: PropertyKind;
  structure: Structure;
  title: string;
  /** One-sentence summary shown in metadata and share previews. */
  summary: string;
  /** Description paragraphs (plain text, no emoji). */
  description: string[];
  /** Null means "cijena na upit". */
  price: Price | null;
  location: PropertyLocation;
  /** Living area in m². */
  area: number;
  /** Additional terrace/balcony area in m². */
  terraceArea?: number;
  bedrooms?: number;
  bathrooms?: number;
  floor?: number;
  totalFloors?: number;
  yearBuilt?: number;
  furnishing?: Furnishing;
  heating?: string;
  /** Orientation of the main living area, e.g. "Jug / jugozapad". */
  orientation?: string;
  /** Window and door materials, e.g. "PVC, trostruko staklo". */
  joinery?: string;
  /** Energy efficiency class on the certificate, e.g. "B". */
  energyClass?: string;
  parkingSpaces?: number;
  /** Rentals: deposit in euros. */
  deposit?: number;
  /** Rentals: ISO date from which the apartment is available. */
  availableFrom?: string;
  /** Rentals: minimum lease, in months. */
  minimumLeaseMonths?: number;
  amenities: AmenityId[];
  images: PropertyImage[];
  /** Slug of the responsible team member (agency.team). Unset → the inquiry card shows the agency team. */
  agentSlug?: string;
  featured?: boolean;
  /** ISO date; used for "Najnovije" sorting. */
  publishedAt: string;
}

/** Lightweight shape used by cards, saved list and related listings. */
export type PropertySummary = Pick<
  Property,
  | 'id'
  | 'slug'
  | 'isDemo'
  | 'status'
  | 'transaction'
  | 'kind'
  | 'structure'
  | 'title'
  | 'price'
  | 'location'
  | 'area'
  | 'bedrooms'
  | 'bathrooms'
  | 'publishedAt'
> & { cover: PropertyImage | null; imageCount: number };

/**
 * Lagan zapis za liste (kartice, filteri, sortiranje, povezani oglasi): sažetak plus polja koja filteri trebaju.
 * Bez opisa i pune galerije (plan §8). Detalj ide zasebnim upitom.
 */
export type PropertyIndexEntry = PropertySummary & Pick<Property, 'amenities' | 'furnishing' | 'floor' | 'featured'>;
