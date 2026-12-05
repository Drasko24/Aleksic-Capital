import type { Metadata } from 'next';
import Link from 'next/link';
import { TeamGrid } from '@/components/about/TeamGrid';
import { OwnerCta } from '@/components/home/OwnerCta';
import { Icon } from '@/components/ui/Icon';
import { agency } from '@/config/agency';
import { aboutContent } from '@/content/about';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'O nama',
  description: 'Aleksić Capital — posredovanje u prodaji i izdavanju stanova u Crnoj Gori. Upoznajte naš tim.',
  alternates: { canonical: '/o-nama' },
};

export default function AboutPage() {
  const { intro, services, team } = aboutContent;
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
          </div>

          <div>
            <h2 className={styles.listTitle}>Čime se bavimo</h2>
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
        </div>
      </section>

      <section className={styles.team} aria-labelledby="team-title">
        <div className="container">
          <p className={styles.eyebrow}>{team.eyebrow}</p>
          <h2 id="team-title" className={styles.sectionTitle}>
            {team.title}
          </h2>
          <TeamGrid team={agency.team} />
        </div>
      </section>

      <OwnerCta />
    </>
  );
}
