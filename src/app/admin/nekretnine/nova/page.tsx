import type { Metadata } from 'next';
import Link from 'next/link';
import { NewPropertyFlow } from '@/components/admin/NewPropertyFlow';
import { agency } from '@/config/agency';
import { cities } from '@/data/locations';
import { requireAdmin } from '@/lib/server/authz';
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
          <p className={styles.sub}>Podaci, fotografije i objava na jednoj stranici. Bez objave se oglas čuva kao nacrt; objava traži najmanje jednu fotografiju.</p>
        </div>
        <Link href="/admin" className={styles.navLink}>Nazad na oglase</Link>
      </header>
      <NewPropertyFlow
        cities={cities.map((c) => ({ id: c.id, name: c.name }))}
        agents={agency.team.map((m) => ({ slug: m.slug, name: m.name }))}
      />
    </div>
  );
}
