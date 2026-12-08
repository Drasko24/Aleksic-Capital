import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import { requireAdmin } from '@/lib/server/authz';
import { signOutAction } from './actions';
import styles from '../simple-page.module.css';

export const metadata: Metadata = { title: 'Administracija', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const staff = await requireAdmin();
  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Administracija</h1>
        <p className={styles.intro}>
          Prijavljeni ste kao {staff.name} ({staff.role === 'owner' ? 'vlasnik' : 'administrator'}). Upravljanje oglasima stiže u sljedećoj fazi.
        </p>
      </header>
      <div style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
        {staff.role === 'owner' && (
          <Link href="/admin/tim" className={buttonClass({ variant: 'secondary' })}>
            Tim
          </Link>
        )}
        <form action={signOutAction}>
          <button type="submit" className={buttonClass({ variant: 'secondary' })}>
            Odjavi se
          </button>
        </form>
      </div>
    </div>
  );
}
