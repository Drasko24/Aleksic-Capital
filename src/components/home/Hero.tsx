import { getActiveHero, toPictureData } from '@/data/images/hero';
import { HeroMedia } from './HeroMedia';
import styles from './Hero.module.css';

/** Approved hero copy (revised by the client, December 2026) — do not rewrite or translate. */
const HERO_COPY = {
  name: 'Aleksić Capital',
  descriptor: 'Real Estate Montenegro',
  line: ['Nekretnine koje imaju vrijednost.', 'Vaša vizija. Naš prostor.'],
} as const;

/**
 * Full-screen photographic hero: the agency name, the "Real Estate Montenegro"
 * descriptor below it and one supporting line, centred above the middle of the screen; the property search
 * floats across the photograph's bottom edge.
 *
 * Art direction: portrait viewports get the dedicated vertical photo, landscape
 * viewports the horizontal one. A native <picture> means the browser downloads
 * only the matching file. The day photograph is the high-priority LCP image; the night
 * counterpart is added by NightHeroLayer only after the page has loaded (or when the
 * visitor is in night mode) and fades in once decoded.
 */
export function Hero({ children }: { children?: React.ReactNode }) {
  const { alt, desktop, mobile, night } = getActiveHero();

  return (
    <section
      className={styles.hero}
      aria-labelledby="hero-title"
      style={
        {
          '--hero-color-desktop': desktop.color,
          '--hero-color-mobile': mobile.color,
          '--hero-position-desktop': desktop.position,
          '--hero-position-mobile': mobile.position,
          '--hero-night-position-desktop': night?.desktop.position ?? desktop.position,
          '--hero-night-position-mobile': night?.mobile.position ?? mobile.position,
        } as React.CSSProperties
      }
    >
      <HeroMedia day={toPictureData(desktop, mobile)} night={night && toPictureData(night.desktop, night.mobile)} alt={alt} />

      <div className={styles.content}>
        <h1 id="hero-title" className={styles.title}>
          {HERO_COPY.name}
        </h1>
        <p className={styles.descriptor}>{HERO_COPY.descriptor}</p>
        {/* One line from 768px; one sentence group per line on phones. */}
        <p className={styles.line}>
          <span className={styles.linePart}>{HERO_COPY.line[0]}</span>{' '}
          <span className={styles.linePart}>{HERO_COPY.line[1]}</span>
        </p>
      </div>

      {children && <div className={styles.search}>{children}</div>}
    </section>
  );
}
