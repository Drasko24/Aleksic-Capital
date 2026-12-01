import Link from 'next/link';
import { buttonClass } from '../ui/button';
import { Icon } from '../ui/Icon';
import styles from './OwnerCta.module.css';

interface OwnerCtaProps {
  title?: string;
  text?: string;
}

export function OwnerCta({
  title = 'Prodajete ili izdajete stan?',
  text = 'Javite nam se sa osnovnim podacima o nekretnini — lokacijom, površinom i strukturom — i dogovorićemo sljedeće korake.',
}: OwnerCtaProps) {
  return (
    <section className={styles.section} aria-labelledby="owner-cta-title">
      <div className={`container ${styles.inner}`}>
        <div className={styles.text}>
          <h2 id="owner-cta-title" className={styles.title}>
            {title}
          </h2>
          <p className={styles.body}>{text}</p>
        </div>
        <Link href="/kontakt" className={buttonClass({ variant: 'inverse' })}>
          Kontaktirajte agenciju
          <Icon name="arrow-right" size={18} />
        </Link>
      </div>
    </section>
  );
}
