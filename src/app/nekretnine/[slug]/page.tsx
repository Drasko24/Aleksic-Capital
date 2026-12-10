import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AmenityList } from '@/components/property/AmenityList';
import { ContactPanel } from '@/components/property/ContactPanel';
import { Gallery } from '@/components/property/Gallery';
import { FactGroups, KeyFacts } from '@/components/property/KeyFacts';
import { LocationSection } from '@/components/property/LocationSection';
import { MobileContactBar } from '@/components/property/MobileContactBar';
import { PropertyGrid } from '@/components/property/PropertyGrid';
import { SaveButton } from '@/components/property/SaveButton';
import { ShareButton } from '@/components/property/ShareButton';
import { DemoNotice } from '@/components/ui/DemoNotice';
import { Icon } from '@/components/ui/Icon';
import { getCity } from '@/data/locations';
import { propertyRepository } from '@/data/repository';
import { messages } from '@/i18n';
import { formatDate, formatNumber, formatPrice, formatPricePerSquareMetre } from '@/lib/format';
import { serializeJsonLd } from '@/lib/json-ld';
import { detailedFactGroups, keyFacts } from '@/lib/properties/facts';
import { transactionPath } from '@/lib/properties/filters';
import styles from './page.module.css';

type Params = { params: Promise<{ slug: string }> };

// Bez Full Route Cache-a: Next ga zapisuje na disk (uklj. 404 stranice) i servira poslije restarta i bez obzira na bazu.
// Podaci su ionako u Data Cache-u sa tagovima (catalog, property:<slug>), pa invalidacija važi i za 404.
export const dynamic = 'force-dynamic';

// Build ne smije tražiti bazu: detalji se renderuju na zahtjev i keširaju kroz tagove (property:<slug>, catalog).
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const property = await propertyRepository.getBySlug((await params).slug);
  if (!property) return {};
  const city = getCity(property.location.city);
  const cover = property.images[0];
  return {
    title: `${property.title}${city ? `, ${city.name}` : ''}`,
    description: `${property.summary} ${formatPrice(property.price)}.`,
    alternates: { canonical: `/nekretnine/${property.slug}` },
    openGraph: {
      title: property.title,
      description: property.summary,
      images: cover ? [{ url: cover.src, width: cover.width, height: cover.height, alt: cover.alt }] : undefined,
    },
  };
}

export default async function PropertyPage({ params }: Params) {
  const property = await propertyRepository.getBySlug((await params).slug);
  if (!property) notFound();

  const related = await propertyRepository.listRelated(property, 3);
  const city = getCity(property.location.city);
  const place = [property.location.district, city?.name].filter(Boolean).join(', ');
  const perSquare = formatPricePerSquareMetre(property.price, property.area);
  const backPath = transactionPath(property.transaction);
  const statusLabel = property.status !== 'available' ? messages.property.status[property.status] : null;
  const amenities = property.amenities;
  const factGroups = detailedFactGroups(property);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Offer',
    name: property.title,
    description: property.summary,
    ...(property.price && { price: property.price.amount, priceCurrency: property.price.currency }),
    itemOffered: {
      '@type': 'Apartment',
      name: property.title,
      floorSize: { '@type': 'QuantitativeValue', value: property.area, unitCode: 'MTK' },
      ...(property.bedrooms !== undefined && { numberOfBedrooms: property.bedrooms }),
      address: { '@type': 'PostalAddress', addressLocality: city?.name, addressCountry: 'ME' },
    },
  };

  return (
    <div className={styles.page}>
      {!property.isDemo && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      )}
      <div className={`container ${styles.narrow}`}>
        <div className={styles.topbar}>
          <Link href={backPath} className={styles.back}>
            <Icon name="chevron-left" size={16} />
            Nazad na ponudu
          </Link>
          <div className={styles.tools}>
            <ShareButton title={property.title} />
            <SaveButton propertyId={property.id} title={property.title} variant="labeled" />
          </div>
        </div>

        {property.isDemo && <DemoNotice className={styles.demo}>{messages.property.demoNotice}</DemoNotice>}

        <Gallery images={property.images} title={property.title} place={place} />

        <header className={styles.header}>
          <div className={styles.headLeft}>
            <p className={styles.tags}>
              <span className={styles.tag}>{messages.transaction[property.transaction]}</span>
              {statusLabel && <span className={`${styles.tag} ${styles.statusTag}`}>{statusLabel}</span>}
            </p>
            <h1 className={styles.title}>{property.title}</h1>
            <p className={styles.place}>
              <Icon name="map-pin" size={16} />
              <span>
                {place}
                {property.location.note && <> — {property.location.note}</>}
              </span>
            </p>
          </div>
          <div className={styles.priceBlock}>
            {property.price ? (
              <p className={`${styles.price} tabular`}>
                {formatNumber(property.price.amount)} €
                {property.price.period === 'month' && (
                  <span className={styles.period}>{messages.property.perMonthSuffix}</span>
                )}
              </p>
            ) : (
              <p className={styles.price}>{messages.property.priceOnRequest}</p>
            )}
            {perSquare && <p className={`${styles.perSquare} tabular`}>{perSquare}</p>}
          </div>
        </header>

        <section aria-label="Ključni podaci" className={styles.keyFacts}>
          <KeyFacts facts={keyFacts(property)} />
        </section>

        <div className={styles.columns}>
          <div className={styles.main}>
            <section aria-labelledby="opis" className={styles.block}>
              <h2 id="opis" className={styles.blockTitle}>
                O nekretnini
              </h2>
              <div className={styles.description}>
                {property.description.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </section>

            {amenities.length > 0 && (
              <section aria-labelledby="pogodnosti" className={styles.block}>
                <h2 id="pogodnosti" className={styles.blockTitle}>
                  Pogodnosti
                </h2>
                <AmenityList amenities={amenities} />
              </section>
            )}

            {factGroups.length > 0 && (
              <section aria-labelledby="karakteristike" className={styles.block}>
                <h2 id="karakteristike" className={styles.blockTitle}>
                  Detaljne karakteristike
                </h2>
                <FactGroups groups={factGroups} />
              </section>
            )}

            <LocationSection property={property} place={place} />

            <p className={styles.published}>
              Objavljeno {formatDate(property.publishedAt)}
              {property.reference && (
                <>
                  {' · '}
                  {messages.property.reference}: <span className="tabular">{property.reference}</span>
                </>
              )}
            </p>
          </div>

          <div className={styles.aside}>
            <ContactPanel property={property} />
          </div>
        </div>
      </div>

      {related.length > 0 && (
        <section className={styles.related} aria-labelledby="slicni">
          <div className="container">
            <div className={styles.relatedHead}>
              <div>
                <p className={styles.eyebrow}>Slične nekretnine</p>
                <h2 id="slicni" className={styles.relatedTitle}>
                  Slični oglasi
                </h2>
              </div>
              <Link href={backPath} className={styles.relatedLink}>
                {property.transaction === 'sale' ? 'Svi stanovi na prodaju' : 'Svi stanovi za izdavanje'}
                <Icon name="arrow-right" size={18} />
              </Link>
            </div>
            <PropertyGrid properties={related} showTransaction />
          </div>
        </section>
      )}

      <MobileContactBar price={property.price} />
    </div>
  );
}
