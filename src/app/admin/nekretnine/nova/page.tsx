import type { Metadata } from 'next';
import Link from 'next/link';
import { PropertyForm } from '@/components/admin/PropertyForm';
import { emptyValues } from '@/components/admin/form-values';
import { agency } from '@/config/agency';
import { cities } from '@/data/locations';
import { requireAdmin } from '@/lib/server/authz';
import { createPropertyAction } from '../actions';
import styles from '../../admin.module.css';

export const metadata: Metadata = { title: 'Novi oglas', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function NewPropertyPage() {
  await requireAdmin();
  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>Novi oglas</h1>
          <p className={styles.sub}>Oglas se čuva kao nacrt. Objava je moguća kad su ispunjeni svi uslovi, uključujući fotografiju.</p>
        </div>
        <Link href="/admin" className={styles.navLink}>Nazad na oglase</Link>
      </header>
      <PropertyForm
        action={createPropertyAction}
        values={emptyValues}
        cities={cities.map((c) => ({ id: c.id, name: c.name }))}
        agents={agency.team.map((m) => ({ slug: m.slug, name: m.name }))}
        submitLabel="Sačuvaj nacrt"
      />
    </div>
  );
}
