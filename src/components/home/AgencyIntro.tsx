import Image from 'next/image';
import Link from 'next/link';
import { aboutContent } from '@/content/about';
import { textLinkClass } from '../ui/button';
import { Icon } from '../ui/Icon';
import styles from './AgencyIntro.module.css';

export function AgencyIntro() {
  const { homeIntro } = aboutContent;
  return (
    <section className={styles.section} aria-labelledby="agency-intro-title">
      <div className={`container ${styles.grid}`}>
        <figure className={styles.figure}>
          <div className={styles.media}>
            <Image
              src={homeIntro.image.src}
              alt={homeIntro.image.alt}
              fill
              sizes="(min-width: 1024px) 40vw, 92vw"
              quality={75}
              className={styles.image}
            />
          </div>
          <figcaption className={styles.caption}>Ilustrativna fotografija</figcaption>
        </figure>
        <div className={styles.text}>
          <p className={styles.eyebrow}>{homeIntro.eyebrow}</p>
          <h2 id="agency-intro-title" className={styles.title}>
            {homeIntro.title}
          </h2>
          <p className={styles.body}>{homeIntro.text}</p>
          <ul role="list" className={styles.links}>
            <li>
              <Link href="/prodaja" className={styles.row}>
                <span>Kupujete stan</span>
                <span className={styles.rowHint}>Ponuda za prodaju</span>
                <Icon name="arrow-right" size={20} />
              </Link>
            </li>
            <li>
              <Link href="/izdavanje" className={styles.row}>
                <span>Tražite stan za zakup</span>
                <span className={styles.rowHint}>Dugoročno izdavanje</span>
                <Icon name="arrow-right" size={20} />
              </Link>
            </li>
          </ul>
          <Link href="/o-nama" className={textLinkClass}>
            Više o agenciji
            <Icon name="arrow-right" size={18} />
          </Link>
        </div>
      </div>
    </section>
  );
}
