import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { OwnerProfiles } from '@/components/about/OwnerProfiles';
import { OwnerCta } from '@/components/home/OwnerCta';
import { DemoNotice } from '@/components/ui/DemoNotice';
import { Icon } from '@/components/ui/Icon';
import { agency } from '@/config/agency';
import { aboutContent } from '@/content/about';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'O nama',
  description: 'Aleksić Capital — posredovanje u prodaji i izdavanju stanova u Crnoj Gori.',
  alternates: { canonical: '/o-nama' },
};

export default function AboutPage() {
  const { intro, services, owners, isTemporary } = aboutContent;
  return (
    <>
      <section className={styles.intro} aria-labelledby="about-title">
        <div className={`container ${styles.introGrid}`}>
          <div className={styles.introText}>
            <p className={styles.eyebrow}>{intro.eyebrow}</p>
            <h1 id="about-title" className={styles.title}>
              {intro.title}
            </h1>
            {intro.paragraphs.map((p) => (
              <p key={p} className={styles.lead}>
                {p}
              </p>
            ))}
            {isTemporary && agency.demoMode && (
              <DemoNotice>Privremeni sadržaj: tekst ove stranice biće zamijenjen zvaničnim opisom agencije.</DemoNotice>
            )}
          </div>
          <figure className={styles.figure}>
            <div className={styles.media}>
              <Image
                src={intro.image.src}
                alt={intro.image.alt}
                fill
                priority
                sizes="(min-width: 1024px) 50vw, 100vw"
                quality={80}
                className={styles.image}
              />
            </div>
            <figcaption className={styles.caption}>Ilustrativna fotografija — obala kod Bara</figcaption>
          </figure>
        </div>
      </section>

      <section className={styles.services} aria-labelledby="services-title">
        <div className={`container ${styles.servicesGrid}`}>
          <h2 id="services-title" className={styles.sectionTitle}>
            Čime se bavimo
          </h2>
          <ol role="list" className={styles.serviceList}>
            {services.map((s, i) => (
              <li key={s.title} className={styles.service}>
                <span className={`${styles.index} tabular`} aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className={styles.serviceText}>
                  <h3 className={styles.serviceTitle}>{s.title}</h3>
                  <p>{s.text}</p>
                </div>
                <Link href={s.href} className={styles.serviceLink}>
                  {s.linkLabel}
                  <Icon name="arrow-right" size={18} />
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className={styles.owners} aria-labelledby="owners-title">
        <div className="container">
          <h2 id="owners-title" className={styles.sectionTitle}>
            {owners.title}
          </h2>
          <OwnerProfiles owners={agency.owners} pendingNote={owners.pendingNote} />
        </div>
      </section>

      <OwnerCta />
    </>
  );
}
