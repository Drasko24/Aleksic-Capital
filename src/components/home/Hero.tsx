import { getActiveHero, HERO_PORTRAIT_QUERY, type ResolvedHeroPhoto } from '@/data/images/hero';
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
 * only the matching file (no preload, which would fetch both).
 */
function HeroPicture({
  desktop,
  mobile,
  alt,
  className,
  priority,
}: {
  desktop: ResolvedHeroPhoto;
  mobile: ResolvedHeroPhoto;
  alt: string;
  className?: string;
  priority: boolean;
}) {
  return (
    <picture>
      <source media={HERO_PORTRAIT_QUERY} type="image/avif" srcSet={mobile.srcSet('avif')} sizes={mobile.sizes} width={mobile.width} height={mobile.height} />
      <source media={HERO_PORTRAIT_QUERY} type="image/webp" srcSet={mobile.srcSet('webp')} sizes={mobile.sizes} width={mobile.width} height={mobile.height} />
      <source type="image/avif" srcSet={desktop.srcSet('avif')} sizes={desktop.sizes} />
      {/* Pre-optimized responsive files (scripts/optimize-hero-images.mjs) instead of next/image:
          per-orientation art direction with one eager request per theme and widths above 2560px. */}
      <img
        className={className}
        src={desktop.fallbackSrc}
        srcSet={desktop.srcSet('webp')}
        sizes={desktop.sizes}
        width={desktop.width}
        height={desktop.height}
        alt={alt}
        fetchPriority={priority ? 'high' : 'auto'}
        loading="eager"
      />
    </picture>
  );
}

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
      <div className={styles.media}>
        <HeroPicture desktop={desktop} mobile={mobile} alt={alt} className={styles.image} priority />
        {/* Night photograph of the same property: stacked above, faded in by CSS when
            <html data-theme="night"> (no JavaScript, no layout shift). */}
        {night && (
          <HeroPicture desktop={night.desktop} mobile={night.mobile} alt="" className={`${styles.image} ${styles.night}`} priority={false} />
        )}
      </div>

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
