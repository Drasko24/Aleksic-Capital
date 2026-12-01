import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AmenityList } from '@/components/property/AmenityList';
import { ContactPanel } from '@/components/property/ContactPanel';
import { Gallery } from '@/components/property/Gallery';
import { DetailedFacts, KeyFacts } from '@/components/property/KeyFacts';
import { MobileContactBar } from '@/components/property/MobileContactBar';
import { PropertyGrid } from '@/components/property/PropertyGrid';
import { SaveButton } from '@/components/property/SaveButton';
import { ShareButton } from '@/components/property/ShareButton';
import { DemoNotice } from '@/components/ui/DemoNotice';
import { Icon } from '@/components/ui/Icon';
import { getCity } from '@/data/locations';
import { propertyRepository } from '@/data/repository';
import { messages } from '@/i18n';
import { formatDate, formatPrice, formatPricePerSquareMetre } from '@/lib/format';
import { detailedFacts, keyFacts } from '@/lib/properties/facts';
import { transactionPath } from '@/lib/properties/filters';
import styles from './page.module.css';

type Params = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  const slugs = await propertyRepository.listSlugs();
  return slugs.map((slug) => ({ slug }));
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
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      )}
      <div className="container">
        <div className={styles.topbar}>
          <Link href={backPath} className={styles.back}>
            <Icon name="arrow-left" size={18} />
            {property.transaction === 'sale' ? 'Nazad na prodaju' : 'Nazad na izdavanje'}
          </Link>
          <div className={styles.tools}>
            <ShareButton title={property.title} />
            <SaveButton propertyId={property.id} title={property.title} variant="labeled" />
          </div>
        </div>

        <header className={styles.header}>
          <div className={styles.heading}>
            <p className={styles.meta}>
              <span className={styles.transaction}>{messages.transactionAdjective[property.transaction]}</span>
              <span aria-hidden="true">·</span>
              <span className={styles.place}>
                <Icon name="map-pin" size={16} />
                {place}
                {property.location.note && <> — {property.location.note}</>}
              </span>
            </p>
            <h1 className={styles.title}>{property.title}</h1>
          </div>
          <div className={styles.priceBlock}>
            {statusLabel && <p className={styles.status}>{statusLabel}</p>}
            <p className={`${styles.price} tabular`}>{formatPrice(property.price)}</p>
            {perSquare && <p className={`${styles.perSquare} tabular`}>{perSquare}</p>}
          </div>
        </header>

        {property.isDemo && <DemoNotice className={styles.demo}>{messages.property.demoNotice}</DemoNotice>}

        <Gallery images={property.images} title={property.title} />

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

            <section aria-labelledby="karakteristike" className={styles.block}>
              <h2 id="karakteristike" className={styles.blockTitle}>
                Karakteristike
              </h2>
              <DetailedFacts facts={detailedFacts(property)} />
            </section>

            {amenities.length > 0 && (
              <section aria-labelledby="pogodnosti" className={styles.block}>
                <h2 id="pogodnosti" className={styles.blockTitle}>
                  Pogodnosti
                </h2>
                <AmenityList amenities={amenities} />
              </section>
            )}

            <p className={styles.published}>Objavljeno {formatDate(property.publishedAt)}</p>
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
              <h2 id="slicni" className={styles.relatedTitle}>
                Slični oglasi
              </h2>
              <Link href={backPath} className={styles.relatedLink}>
                {property.transaction === 'sale' ? 'Svi stanovi na prodaju' : 'Svi stanovi za izdavanje'}
                <Icon name="arrow-right" size={18} />
              </Link>
            </div>
            <PropertyGrid properties={related} />
          </div>
        </section>
      )}

      <MobileContactBar price={property.price} />
    </div>
  );
}
