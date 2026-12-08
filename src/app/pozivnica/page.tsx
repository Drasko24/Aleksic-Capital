import type { Metadata } from 'next';
import styles from '../simple-page.module.css';
import { AcceptForm } from './AcceptForm';

export const metadata: Metadata = { title: 'Pozivnica', robots: { index: false, follow: false } };

export default function InvitationPage() {
  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Pozivnica</h1>
        <p className={styles.intro}>Napravite nalog za administraciju. Pozivnica važi 48 sati i može se iskoristiti jednom.</p>
      </header>
      <AcceptForm />
    </div>
  );
}
