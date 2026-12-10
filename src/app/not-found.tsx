import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import styles from './status-page.module.css';

export default function NotFound() {
  return (
    <section className={`container ${styles.page}`}>
      <p className={styles.code}>404</p>
      <h1 className={styles.title}>Stranica nije pronađena</h1>
      <p className={styles.text}>Provjerite adresu ili se vratite na naslovnu stranu.</p>
      <div className={styles.actions}>
        <Link href="/" className={buttonClass()}>
          Naslovna
        </Link>
        <Link href="/prodaja" className={buttonClass({ variant: 'secondary' })}>
          Pogledajte ponudu
        </Link>
      </div>
    </section>
  );
}
