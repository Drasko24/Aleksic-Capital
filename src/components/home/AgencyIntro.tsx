import Link from "next/link";
import { aboutContent } from "@/content/about";
import { resolve } from "@/data/images/hero";
import { textLinkClass } from "../ui/button";
import { Icon } from "../ui/Icon";
import { SlideIn } from "../ui/SlideIn";
import styles from "./AgencyIntro.module.css";

/** The panoramic photograph is scaled to the box height (cover), so it renders wider than the box. */
const DESKTOP_SIZES = '(min-width: 1024px) 125vw, 190vw';

export function AgencyIntro() {
  const { homeIntro } = aboutContent;
  const desktop = resolve({ image: homeIntro.image.desktop, position: '66% 50%' });
  const mobile = resolve({ image: homeIntro.image.mobile, position: '50% 50%' });
  return (
    <section className={styles.section} aria-labelledby="agency-intro-title">
      <div className={`container ${styles.grid}`}>
        <SlideIn from="left">
          <figure className={styles.figure}>
            <div className={styles.media}>
              <picture>
                <source
                  media="(max-width: 767px)"
                  type="image/avif"
                  srcSet={mobile.srcSet('avif')}
                  sizes="92vw"
                />
                <source media="(max-width: 767px)" type="image/webp" srcSet={mobile.srcSet('webp')} sizes="92vw" />
                <source type="image/avif" srcSet={desktop.srcSet('avif')} sizes={DESKTOP_SIZES} />
                {/* Pre-optimized files from scripts/optimize-hero-images.mjs (see hero.ts). */}
                <img
                  className={styles.image}
                  src={desktop.fallbackSrc}
                  srcSet={desktop.srcSet('webp')}
                  sizes={DESKTOP_SIZES}
                  width={desktop.width}
                  height={desktop.height}
                  alt={homeIntro.image.alt}
                  loading="lazy"
                  decoding="async"
                />
              </picture>
            </div>
            <figcaption className={styles.caption}>Ilustrativna fotografija</figcaption>
          </figure>
        </SlideIn>
        <SlideIn from="right">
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
        </SlideIn>
      </div>
    </section>
  );
}
