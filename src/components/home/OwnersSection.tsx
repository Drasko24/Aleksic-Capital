import Image from 'next/image';
import Link from 'next/link';
import { siteImages } from '@/data/images';
import { Icon } from '../ui/Icon';
import styles from './OwnersSection.module.css';

/** Dark homepage section for property owners: editorial copy and CTA left, photograph right on desktop (photo first on mobile). */
export function OwnersSection() {
  const image = siteImages.owners;
  return (
    <section className={styles.section} aria-labelledby="owners-title">
      <div className={`container ${styles.grid}`}>
        <div className={styles.media}>
          <Image
            src={image.src}
            alt={image.alt}
            fill
            sizes="(min-width: 1024px) 42vw, 92vw"
            quality={75}
            className={styles.image}
          />
        </div>

        <div className={styles.content}>
          <p className={styles.eyebrow}>Za vlasnike nekretnina</p>
          <h2 id="owners-title" className={styles.title}>
            Imate nekretninu? Mi ćemo pronaći pravog kupca.
          </h2>
          <p className={styles.lead}>
            Prodajete ili izdajete nekretninu? Prepustite nam proces predstavljanja vaše nekretnine i povezivanja sa
            potencijalnim kupcima i zakupcima.
          </p>

          <div className={styles.info}>
            <Icon name="user" size={22} className={styles.infoIcon} />
            <div>
              <h3 className={styles.infoTitle}>Profesionalna podrška</h3>
              <p className={styles.infoText}>Individualan pristup i posvećenost tokom cijelog procesa.</p>
            </div>
          </div>

          <Link href="/kontakt#upit" className={styles.cta}>
            Oglasite svoju nekretninu
            <Icon name="arrow-right" size={18} />
          </Link>
        </div>
      </div>
    </section>
  );
}
