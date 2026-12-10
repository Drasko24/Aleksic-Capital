import { agency } from '@/config/agency';
import { versioned } from '@/config/assets';
import styles from './OfficeMap.module.css';

/**
 * Static office map (public/images/map, day + night illustration) linking to Google Maps for the
 * configured coordinates. Rendered only when coordinates exist. Both illustrations are lazy; the
 * hidden one is never downloaded (display: none).
 */
export function OfficeMap() {
  const coordinates = agency.contact.coordinates;
  if (!coordinates) return null;
  const href = `https://www.google.com/maps/search/?api=1&query=${coordinates.lat},${coordinates.lng}`;
  return (
    <a
      className={styles.map}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Mapa sa lokacijom kancelarije, Iva Vizina, Podgorica. Otvori u Google mapama (otvara se u novom prozoru)"
    >
      {/* Static SVG illustrations: next/image optimisation adds nothing for vector files. */}
      {/* eslint-disable @next/next/no-img-element */}
      <img src={versioned('/images/map/mapa.svg')} alt="" width={1460} height={1024} loading="lazy" className={styles.day} />
      <img src={versioned('/images/map/mapa-night.svg')} alt="" width={1460} height={1024} loading="lazy" className={styles.night} />
      {/* eslint-enable @next/next/no-img-element */}
    </a>
  );
}
