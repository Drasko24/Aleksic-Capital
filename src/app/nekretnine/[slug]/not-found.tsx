import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import styles from '../../status-page.module.css';

export default function PropertyNotFound() {
  return (
    <section className={`container ${styles.page}`}>
      <p className={styles.code}>404</p>
      <h1 className={styles.title}>Oglas nije pronađen</h1>
      <p className={styles.text}>Oglas je možda uklonjen ili je adresa pogrešno unesena.</p>
      <div className={styles.actions}>
        <Link href="/prodaja" className={buttonClass()}>
          Stanovi na prodaju
        </Link>
        <Link href="/izdavanje" className={buttonClass({ variant: 'secondary' })}>
          Stanovi za izdavanje
        </Link>
      </div>
    </section>
  );
}
