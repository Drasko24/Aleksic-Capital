import Image from 'next/image';
import Link from 'next/link';
import { SaveButton } from '@/components/property/SaveButton';
import { getCity } from '@/data/locations';
import { messages } from '@/i18n';
import { formatArea, formatPrice, plural } from '@/lib/format';
import type { PropertySummary } from '@/lib/properties/types';
import styles from './ConceptCard.module.css';

/**
 * Card used only by the concept previews.
 * a — soft editorial (rounded image, serif-free details)
 * b — immersive portrait card for the carousel
 * c — compact urban card (meta chips on one line)
 */
export function ConceptCard({
  property,
  variant,
  sizes,
}: {
  property: PropertySummary;
  variant: 'a' | 'b' | 'c';
  sizes: string;
}) {
  const city = getCity(property.location.city);
  const place = [property.location.district, city?.name].filter(Boolean).join(', ');
  const rooms =
    property.structure === 'studio'
      ? messages.structure.studio
      : property.bedrooms !== undefined
        ? `${property.bedrooms} ${plural(property.bedrooms, messages.property.bedroomsShort)}`
        : null;

  return (
    <article className={`${styles.card} ${styles[variant]}`}>
      <div className={styles.media}>
        {property.cover && (
          <Image src={property.cover.src} alt="" fill sizes={sizes} quality={75} className={styles.image} />
        )}
        <span className={styles.tag}>
          {property.isDemo ? 'Demo · ' : ''}
          {messages.transaction[property.transaction]}
        </span>
        <SaveButton propertyId={property.id} title={property.title} className={styles.save} />
      </div>
      <div className={styles.body}>
        <p className={styles.place}>{place}</p>
        <h3 className={styles.title}>
          <Link href={`/nekretnine/${property.slug}`} className={styles.link}>
            {property.title}
          </Link>
        </h3>
        <p className={styles.facts}>
          <span>{formatArea(property.area)}</span>
          {rooms && <span>{rooms}</span>}
        </p>
        <p className={styles.price}>{formatPrice(property.price)}</p>
      </div>
    </article>
  );
}
