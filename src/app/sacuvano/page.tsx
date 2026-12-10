import type { Metadata } from 'next';
import { SavedList } from '@/components/saved/SavedList';
import styles from '../simple-page.module.css';

export const metadata: Metadata = {
  title: 'Sačuvane nekretnine',
  description: 'Nekretnine koje ste sačuvali na ovom uređaju.',
  robots: { index: false },
};

export default function SavedPage() {
  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Sačuvane nekretnine</h1>
        <p className={styles.intro}>Oglasi koje ste sačuvali čuvaju se samo u ovom pregledaču, na ovom uređaju.</p>
      </header>
      <SavedList />
    </div>
  );
}
