import type { Metadata } from 'next';
import { requireOwner } from '@/lib/server/authz';
import styles from '../../simple-page.module.css';

export const metadata: Metadata = { title: 'Tim', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function TeamPage() {
  await requireOwner();
  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Tim</h1>
        <p className={styles.intro}>Pozivnice i nalozi stižu u fazi 7. Ovu stranicu vidi samo vlasnik.</p>
      </header>
    </div>
  );
}
