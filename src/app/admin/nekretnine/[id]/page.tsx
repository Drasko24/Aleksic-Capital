import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PhotoManager } from '@/components/admin/PhotoManager';
import { PropertyForm } from '@/components/admin/PropertyForm';
import { StatusPanel } from '@/components/admin/StatusPanel';
import { valuesFromRow } from '@/components/admin/form-values';
import { agency } from '@/config/agency';
import { cities } from '@/data/locations';
import { variantWidths } from '@/lib/media';
import { listPhotos } from '@/lib/server/admin-photos';
import { getAdminProperty } from '@/lib/server/admin-properties';
import { requireAdmin } from '@/lib/server/authz';
import { getDb } from '@/lib/server/db';
import { updatePropertyAction } from '../actions';
import styles from '../../admin.module.css';

export const metadata: Metadata = { title: 'Uredi oglas', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function EditPropertyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ novo?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const data = await getAdminProperty(getDb(), id);
  if (!data) notFound();
  const { row } = data;
  const photos = await listPhotos(getDb(), row.id);
  const isNew = (await searchParams).novo === '1';
  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>{row.title}</h1>
          <p className={styles.sub}>{isNew ? 'Nacrt je kreiran. ' : ''}{row.isDemo ? 'Demonstracijski oglas. ' : ''}Fotografije: {data.imageCount}. <a href="#status" className={styles.navLink}>Status i objava</a></p>
        </div>
        <Link href="/admin" className={styles.navLink}>Nazad na oglase</Link>
      </header>
      <div className={styles.editor}>
        <div className={styles.main}>
        <div>
          <PhotoManager
            propertyId={row.id}
            published={row.publication === 'published'}
            photos={photos.map((p) => ({ id: p.id, thumb: `/media/${p.storageKey}-${variantWidths(p.width)[0]}.webp`, alt: p.alt, width: p.width, height: p.height }))}
          />
        </div>
        <PropertyForm
          action={updatePropertyAction.bind(null, row.id)}
          values={valuesFromRow(row)}
          cities={cities.map((c) => ({ id: c.id, name: c.name }))}
          agents={agency.team.map((m) => ({ slug: m.slug, name: m.name }))}
          slugLocked={row.slugLocked}
          submitLabel="Sačuvaj izmjene"
        />
        </div>
        <div className={styles.side}>
          <StatusPanel
            id={row.id}
            publication={row.publication}
            availability={row.availability}
            transaction={row.transaction}
            featured={row.featured}
            featuredCount={data.featuredCount}
            blockers={data.blockers}
          />
        </div>
      </div>
    </div>
  );
}
