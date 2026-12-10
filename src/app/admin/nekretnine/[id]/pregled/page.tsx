import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { asc, eq } from 'drizzle-orm';
import { propertyImage } from '@/db/schema';
import { Gallery } from '@/components/property/Gallery';
import { AmenityList } from '@/components/property/AmenityList';
import { FactGroups, KeyFacts } from '@/components/property/KeyFacts';
import { getCity } from '@/data/locations';
import { rowToProperty } from '@/data/property-mapper';
import { messages } from '@/i18n';
import { formatNumber } from '@/lib/format';
import { detailedFactGroups, keyFacts } from '@/lib/properties/facts';
import { getAdminProperty } from '@/lib/server/admin-properties';
import { requireAdmin } from '@/lib/server/authz';
import { getDb } from '@/lib/server/db';
import styles from '../../../admin.module.css';

export const metadata: Metadata = { title: 'Pregled oglasa', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

// Pregled prije objave: isti podaci i iste komponente kao javni detalj, ali čita direktno iz baze (bez keša) i radi
// za nacrt. Nije javna stranica; ne mijenja javni sajt.
export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const data = await getAdminProperty(getDb(), (await params).id);
  if (!data) notFound();
  // Nacrt nema published_at; za pregled se koristi datum kreiranja (mapper traži datum).
  const images = await getDb().select().from(propertyImage).where(eq(propertyImage.propertyId, data.row.id)).orderBy(asc(propertyImage.position));
  const p = rowToProperty({ ...data.row, publishedAt: data.row.publishedAt ?? data.row.createdAt }, images);
  const city = getCity(p.location.city);
  const place = [p.location.district, city?.name].filter(Boolean).join(', ');
  const groups = detailedFactGroups(p);
  return (
    <div className={`container ${styles.page}`}>
      <p className={`${styles.notice} ${styles.previewBanner}`} role="note">
        Pregled prije objave. Ovako će oglas izgledati posjetiocima; trenutno stanje: <strong>{data.row.publication === 'published' ? 'objavljeno' : data.row.publication === 'draft' ? 'nacrt' : 'arhivirano'}</strong>.{' '}
        <Link href={`/admin/nekretnine/${p.id}`}>Nazad na uređivanje</Link>
      </p>
      <article className={styles.preview}>
        {p.images.length > 0 && <Gallery images={p.images} title={p.title} place={place} />}
        <p className={styles.eyebrow}>{messages.transaction[p.transaction]}{p.status !== 'available' ? ` · ${messages.property.status[p.status]}` : ''}</p>
        <h1 className={styles.previewTitle}>{p.title}</h1>
        <p className={styles.sub}>{[place, p.location.note].filter(Boolean).join(' — ')}</p>
        <p className={`${styles.previewPrice} tabular`}>
          {p.price ? `${formatNumber(p.price.amount)} €${p.price.period === 'month' ? messages.property.perMonthSuffix : ''}` : messages.property.priceOnRequest}
        </p>
        <KeyFacts facts={keyFacts(p)} />
        <p>{p.summary}</p>
        <div className={styles.prose}>{p.description.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
        {p.amenities.length > 0 && <AmenityList amenities={p.amenities} />}
        {groups.length > 0 && <FactGroups groups={groups} />}
        {p.images.length === 0 && <p className={styles.count}>Oglas još nema fotografija.</p>}
      </article>
    </div>
  );
}
