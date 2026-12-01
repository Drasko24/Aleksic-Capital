import Image from 'next/image';
import Link from 'next/link';
import { siteImages } from '@/data/images';
import { buttonClass, textLinkClass } from '../ui/button';
import { Icon } from '../ui/Icon';
import styles from './Hero.module.css';

export function Hero() {
  const image = siteImages.hero;
  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <div className={styles.text}>
        <p className={styles.eyebrow}>Prodaja i izdavanje stanova · Crna Gora</p>
        <h1 id="hero-title" className={styles.title}>
          Prostor za vaše <em>buduće</em> planove.
        </h1>
        <p className={styles.lead}>
          Stanovi na prodaju i za dugoročni zakup u Podgorici i na primorju — sa jasnim podacima o površini,
          strukturi i cijeni.
        </p>
        <div className={styles.actions}>
          <Link href="/prodaja" className={buttonClass()}>
            Pogledajte ponudu
            <Icon name="arrow-right" size={18} />
          </Link>
          <Link href="/izdavanje" className={textLinkClass}>
            Stanovi za izdavanje
          </Link>
        </div>
      </div>
      <figure className={styles.media}>
        <Image
          src={image.src}
          alt={image.alt}
          fill
          priority
          quality={80}
          sizes="(min-width: 1024px) 58vw, 100vw"
          className={styles.image}
        />
        <figcaption className={styles.caption}>Ilustrativna fotografija</figcaption>
      </figure>
    </section>
  );
}
