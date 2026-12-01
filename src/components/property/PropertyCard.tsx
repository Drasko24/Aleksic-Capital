import Image from 'next/image';
import Link from 'next/link';
import { getCity } from '@/data/locations';
import { messages } from '@/i18n';
import { formatArea, formatPrice, formatPricePerSquareMetre, plural } from '@/lib/format';
import type { PropertySummary } from '@/lib/properties/types';
import { Icon } from '../ui/Icon';
import { SaveButton } from './SaveButton';
import styles from './PropertyCard.module.css';

interface PropertyCardProps {
  property: PropertySummary;
  /** Show "Prodaja"/"Izdavanje" when the list mixes transaction types. */
  showTransaction?: boolean;
  /** Above-the-fold cards may load eagerly. */
  priority?: boolean;
  sizes?: string;
  headingLevel?: 'h2' | 'h3';
}

export function PropertyCard({
  property,
  showTransaction = false,
  priority = false,
  sizes = '(min-width: 1024px) 31vw, (min-width: 640px) 46vw, 92vw',
  headingLevel: Heading = 'h3',
}: PropertyCardProps) {
  const city = getCity(property.location.city);
  const place = [city?.name, property.location.district].filter(Boolean).join(' · ');
  const perSquare = formatPricePerSquareMetre(property.price, property.area);
  const statusLabel = property.status !== 'available' ? messages.property.status[property.status] : null;

  return (
    <article className={styles.card}>
      <div className={styles.media}>
        {property.cover ? (
          <Image
            src={property.cover.src}
            alt=""
            fill
            sizes={sizes}
            priority={priority}
            quality={75}
            className={styles.image}
          />
        ) : (
          <div className={styles.placeholder} aria-hidden="true" />
        )}
        <div className={styles.labels}>
          {property.isDemo && <span className={styles.label}>{messages.property.demoLabel}</span>}
          {statusLabel && <span className={`${styles.label} ${styles.status}`}>{statusLabel}</span>}
        </div>
        <SaveButton propertyId={property.id} title={property.title} className={styles.save} />
      </div>

      <div className={styles.body}>
        <p className={styles.meta}>
          <span>{place}</span>
          {showTransaction && <span className={styles.transaction}>{messages.transaction[property.transaction]}</span>}
        </p>
        <Heading className={styles.title}>
          <Link href={`/nekretnine/${property.slug}`} className={styles.link}>
            {property.title}
          </Link>
        </Heading>
        <ul role="list" className={styles.facts} aria-label="Osnovni podaci">
          <li>
            <Icon name="area" size={16} />
            <span className="tabular">{formatArea(property.area)}</span>
          </li>
          {property.structure === 'studio' ? (
            <li>
              <Icon name="bed" size={16} />
              {messages.structure.studio}
            </li>
          ) : (
            property.bedrooms !== undefined && (
              <li>
                <Icon name="bed" size={16} />
                {property.bedrooms} {plural(property.bedrooms, messages.property.bedroomsShort)}
              </li>
            )
          )}
        </ul>
        <p className={styles.price}>
          <span className="tabular">{formatPrice(property.price)}</span>
          {perSquare && <span className={`${styles.perSquare} tabular`}>{perSquare}</span>}
        </p>
      </div>
    </article>
  );
}
