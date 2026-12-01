import type { PropertyImage } from '@/lib/properties/types';
import provenance from './provenance.json';

/**
 * Central image registry. Every local photograph is described in
 * provenance.json (source, author, license, intrinsic size). Components never
 * hard-code image paths or dimensions; they receive PropertyImage objects.
 *
 * To replace an image keep the same file path, or point the data entry at a
 * new file and add it to provenance.json (see docs/image-sources.md).
 */
type ProvenanceEntry = { width: number; height: number; author: string; credit?: string; license?: string };
const registry = provenance as Record<string, ProvenanceEntry>;

export function imageAsset(
  file: string,
  alt: string,
  options: { illustrative?: boolean } = {},
): PropertyImage {
  const entry = registry[file];
  if (!entry) throw new Error(`Image "${file}" is missing from src/data/images/provenance.json`);
  return {
    src: `/images/${file}`,
    width: entry.width,
    height: entry.height,
    alt,
    credit: entry.credit ?? `Foto: ${entry.author} / Unsplash`,
    illustrative: options.illustrative ?? true,
  };
}

/**
 * Authentic photograph supplied by the client (real listing, owner portrait, office).
 * Provenance entry example: { "width": 1800, "height": 1200, "author": "Aleksić Capital",
 * "credit": "Foto: Aleksić Capital", "license": "Vlasništvo klijenta" }
 */
export function clientImage(file: string, alt: string): PropertyImage {
  return imageAsset(file, alt, { illustrative: false });
}

/** Site-level imagery (hero and editorial). All are illustrative stock photographs. */
export const siteImages = {
  hero: imageAsset(
    'hero/residential-facade-warm.webp',
    'Fasada savremene stambene zgrade sa balkonima i zelenilom u toplom popodnevnom svjetlu',
  ),
  editorialBalconies: imageAsset(
    'editorial/balconies-greenery.webp',
    'Fasada stambene zgrade sa balkonima punim zelenila',
  ),
  editorialCoast: imageAsset(
    'editorial/bar-coast-olive.webp',
    'Maslina na stjenovitoj obali iznad mora kod Bara',
  ),
  editorialFacade: imageAsset(
    'editorial/facade-rhythm.webp',
    'Ritam betonskih balkona na savremenoj stambenoj zgradi',
  ),
} as const;
