import Link from 'next/link';
import { siteUrl } from '@/config/agency';
import { getCity } from '@/data/locations';
import { messages } from '@/i18n';
import { listingContactActions, type ContactAction } from '@/lib/contact';
import { formatArea, formatNumber, formatPricePerSquareMetre } from '@/lib/format';
import type { PropertySummary } from '@/lib/properties/types';
import { BrandIcon } from '../ui/BrandIcon';
import { Icon, type IconName } from '../ui/Icon';
import { PhotoImage } from '../ui/PhotoImage';
import { CardPreload } from './CardPreload';
import { SaveButton } from './SaveButton';
import styles from './PropertyCard.module.css';

interface PropertyCardProps {
  property: PropertySummary;
  /** Show "Prodaja"/"Izdavanje" on the photo when the list mixes transaction types. */
  showTransaction?: boolean;
  /** Above-the-fold cards may load eagerly. */
  priority?: boolean;
  sizes?: string;
  headingLevel?: 'h2' | 'h3';
  /** Catalog presentation: surface card with location above a serif title, then facts and price. */
  variant?: 'editorial';
}

const actionIcon: Record<ContactAction['kind'], IconName> = { phone: 'phone', email: 'mail', whatsapp: 'message' } // whatsapp uses BrandIcon;

/**
 * Listing card: photograph (4:3) with offer type and save action, then title,
 * location, key characteristics, price and a row of contact actions.
 * Only data that exists is shown; contact actions come from verified agency channels,
 * otherwise the card links to the inquiry form on the detail page.
 */
export function PropertyCard({
  property,
  showTransaction = false,
  priority = false,
  sizes = '(min-width: 1024px) 31vw, (min-width: 640px) 46vw, 92vw',
  headingLevel: Heading = 'h3',
  variant,
}: PropertyCardProps) {
  const city = getCity(property.location.city);
  const place = [property.location.district, city?.name].filter(Boolean).join(', ');
  const perSquare = formatPricePerSquareMetre(property.price, property.area);
  const statusLabel = property.status !== 'available' ? messages.property.status[property.status] : null;
  const href = `/nekretnine/${property.slug}`;
  const actions = listingContactActions({ title: property.title, url: `${siteUrl}${href}` });

  return (
    <article className={`${styles.card} ${variant === 'editorial' ? styles.editorial : ''}`}>
      <div className={styles.media}>
        {property.cover ? (
          <PhotoImage
            src={property.cover.src}
            alt=""
            fill
            sizes={sizes}
            eager={priority}
            {...(property.cover.blurDataURL && { blurDataURL: property.cover.blurDataURL })}
            quality={75}
            className={styles.image}
          />
        ) : (
          <div className={styles.placeholder} aria-hidden="true" />
        )}
        {property.cover && <CardPreload href={href} cover={property.cover.src} />}
        <div className={styles.labels}>
          {property.isDemo && <span className={styles.label}>{messages.property.demoLabel}</span>}
          {statusLabel && <span className={`${styles.label} ${styles.status}`}>{statusLabel}</span>}
        </div>
        {showTransaction && <span className={styles.transaction}>{messages.transaction[property.transaction]}</span>}
        <SaveButton propertyId={property.id} title={property.title} className={styles.save} />
      </div>

      <div className={styles.body}>
        <Heading className={styles.title}>
          <Link href={href} className={styles.link}>
            {property.title}
          </Link>
        </Heading>
        {place && (
          <p className={styles.place}>
            <Icon name="map-pin" size={16} />
            <span className={styles.placeText}>{place}</span>
          </p>
        )}
        <ul role="list" className={styles.facts} aria-label="Osnovni podaci">
          <li>
            <Icon name="area" size={16} />
            <span className="tabular">{formatArea(property.area)}</span>
          </li>
          <li>
            <Icon name="bed" size={16} />
            {messages.structure[property.structure]}
          </li>
          {property.bathrooms !== undefined && (
            <li>
              <Icon name="bath" size={16} />
              <span>
                <span className="tabular">{property.bathrooms}</span> kup.
                <span className="visually-hidden"> (kupatila)</span>
              </span>
            </li>
          )}
        </ul>
        <p className={styles.price}>
          {property.price ? (
            <span className={`${styles.amount} tabular`}>
              {formatNumber(property.price.amount)} €
              {property.price.period === 'month' && (
                <span className={styles.period}>{messages.property.perMonthSuffix}</span>
              )}
            </span>
          ) : (
            <span className={styles.amount}>{messages.property.priceOnRequest}</span>
          )}
          {perSquare && <span className={`${styles.perSquare} tabular`}>{perSquare}</span>}
        </p>
      </div>

      <div className={styles.actions}>
        {actions.length > 0 ? (
          actions.map((a) => (
            <a
              key={a.kind}
              href={a.href}
              className={styles.action}
              {...(a.external && { target: '_blank', rel: 'noopener noreferrer' })}
            >
              {a.kind === 'whatsapp' ? (
                <BrandIcon name="whatsapp" size={16} />
              ) : (
                <Icon name={actionIcon[a.kind]} size={16} />
              )}
              {a.label}
            </a>
          ))
        ) : (
          <>
            <Link href={`${href}#upit`} className={styles.action}>
              <Icon name="mail" size={16} />
              Pošalji upit
            </Link>
            <Link href={href} className={styles.action} tabIndex={-1} aria-hidden="true">
              Detalji
              <Icon name="arrow-right" size={16} />
            </Link>
          </>
        )}
      </div>
    </article>
  );
}
