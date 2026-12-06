import Image from 'next/image';
import Link from 'next/link';
import { ageOn, type TeamMember } from '@/config/agency';
import { Icon } from '../ui/Icon';
import styles from './TeamGrid.module.css';

/** Montenegrin plural of "godina": 1 godina, 2–4 godine, 5+ godina. */
function yearsWord(n: number): string {
  const last = n % 10;
  if (n % 100 >= 11 && n % 100 <= 14) return 'godina';
  return last === 1 ? 'godina' : last >= 2 && last <= 4 ? 'godine' : 'godina';
}

/**
 * Team cards: a clean chest-up portrait (no overlays), then an editorial information block —
 * name, title, short biography excerpt, a statistics row (age, experience) and "Biografija →".
 * Values come from the team data in src/config/agency.ts; nothing is added.
 */
export function TeamGrid({ team }: { team: TeamMember[] }) {
  return (
    <ul role="list" className={styles.grid}>
      {team.map((member) => {
        const age = ageOn(member.birthDate);
        const framing = member.photo.framing;
        return (
          <li key={member.slug} className={styles.item}>
            <article className={styles.card}>
              <div className={styles.portrait}>
                <Image
                  src={member.photo.src}
                  alt={member.photo.alt}
                  fill
                  sizes="(min-width: 1024px) 24vw, (min-width: 640px) 24vw, 46vw"
                  quality={80}
                  className={styles.image}
                  style={
                    framing
                      ? { transform: `scale(${framing.scale})`, transformOrigin: `${framing.x} ${framing.y}` }
                      : undefined
                  }
                />
              </div>

              <div className={styles.body}>
                <h3 className={styles.name}>
                  <Link href={`/tim/${member.slug}`} className={styles.link}>
                    {member.name}
                  </Link>
                </h3>
                <p className={styles.role}>{member.role}</p>
                {member.bio[0] && <p className={styles.excerpt}>{member.bio[0]}</p>}

                <dl className={styles.stats}>
                  <div className={styles.stat}>
                    <dt className={styles.label}>{yearsWord(age)} starosti</dt>
                    <dd className={`${styles.value} tabular`}>{age}</dd>
                  </div>
                  <div className={styles.stat}>
                    <dt className={styles.label}>{yearsWord(member.experienceYears)} iskustva</dt>
                    <dd className={`${styles.value} tabular`}>{member.experienceYears}</dd>
                  </div>
                </dl>

                <span className={styles.more} aria-hidden="true">
                  Biografija
                  <Icon name="arrow-right" size={16} />
                </span>
              </div>
            </article>
          </li>
        );
      })}
    </ul>
  );
}
