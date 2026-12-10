import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeNext } from '@/lib/safe-next';
import { getStaff } from '@/lib/server/authz';
import { LoginForm } from './LoginForm';
import styles from '../simple-page.module.css';

export const metadata: Metadata = { title: 'Prijava', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await getStaff()) redirect(safeNext(next));
  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Prijava</h1>
        <p className={styles.intro}>Pristup za osoblje agencije.</p>
      </header>
      <LoginForm next={safeNext(next)} />
    </div>
  );
}
