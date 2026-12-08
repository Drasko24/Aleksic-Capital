import type { Metadata } from 'next';
import { requireAdmin } from '@/lib/server/authz';
import styles from '../admin.module.css';
import { ChangePasswordForm } from './ChangePasswordForm';

export const metadata: Metadata = { title: 'Nalog', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const staff = await requireAdmin();
  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>Nalog</h1>
          <p className={styles.sub}>{staff.name} · {staff.role === 'owner' ? 'vlasnik' : 'administrator'}. Promjena lozinke odjavljuje sve ostale sesije.</p>
        </div>
      </header>
      <ChangePasswordForm />
    </div>
  );
}
