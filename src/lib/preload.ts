// Prethodno učitavanje naslovne fotografije detalja (samo u browseru). Poštuje uštedu podataka i sporu mrežu.
import { getImageProps } from 'next/image';
import { dedupeSrcSet } from '@/components/ui/PhotoImage';
import { DETAIL_COVER_QUALITY, DETAIL_COVER_SIZES } from '@/lib/detail-cover';

/** Najviše toliko kartica se preventivno učitava bez interakcije (telefon, vidno polje). */
export const AUTO_PRELOAD_MAX = 4;

interface NetworkInformation {
  saveData?: boolean;
  effectiveType?: string;
}

/** false kad korisnik traži uštedu podataka ili je mreža spora (2g / slow-2g). */
export function canPreload(): boolean {
  const connection = (navigator as Navigator & { connection?: NetworkInformation }).connection;
  if (connection?.saveData) return false;
  if (connection?.effectiveType && /(^|-)2g$/.test(connection.effectiveType)) return false;
  return true;
}

const loaded = new Set<string>();
// Drži reference dok se slika ne učita (inače je GC može otkazati prije nego što uđe u keš).
const inFlight = new Set<HTMLImageElement>();

/**
 * Učitava naslovnu fotografiju detalja u veličini koju će galerija tražiti na ovom ekranu: isti `sizes`, `quality` i
 * loader, pa browser bira istu `srcset` stavku i detalj je pogađa iz keša. Vraća true ako je učitavanje pokrenuto.
 */
export function preloadDetailCover(src: string): boolean {
  if (loaded.has(src) || !canPreload()) return false;
  loaded.add(src);
  const { props } = getImageProps({ src, alt: '', fill: true, sizes: DETAIL_COVER_SIZES, quality: DETAIL_COVER_QUALITY });
  const img = new Image();
  img.decoding = 'async';
  if (props.sizes) img.sizes = props.sizes;
  if (props.srcSet) img.srcset = dedupeSrcSet(props.srcSet);
  inFlight.add(img);
  const release = () => inFlight.delete(img);
  img.addEventListener('load', release, { once: true });
  img.addEventListener('error', release, { once: true });
  img.src = props.src;
  return true;
}
