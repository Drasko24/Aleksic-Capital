import type { Metadata } from 'next';
import styles from '../simple-page.module.css';
import { ResetForm } from './ResetForm';

export const metadata: Metadata = { title: 'Nova lozinka', robots: { index: false, follow: false } };

export default function ResetPasswordPage() {
  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Nova lozinka</h1>
        <p className={styles.intro}>Link važi 30 minuta i može se iskoristiti jednom.</p>
      </header>
      <ResetForm />
    </div>
  );
}
