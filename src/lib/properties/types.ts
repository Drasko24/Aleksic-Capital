/**
 * Typed property model.
 *
 * Designed so that a real listing can be added without UI changes:
 * every characteristic that may be unknown is optional and the UI omits it
 * when absent (never renders placeholders such as "—" for missing facts).
 */

export type TransactionType = 'sale' | 'rent';

export type PropertyKind = 'apartment' | 'studio' | 'penthouse' | 'duplex';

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
  parkingSpaces?: number;
  /** Rentals: deposit in euros. */
  deposit?: number;
  /** Rentals: ISO date from which the apartment is available. */
  availableFrom?: string;
  /** Rentals: minimum lease, in months. */
  minimumLeaseMonths?: number;
  amenities: AmenityId[];
  images: PropertyImage[];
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
