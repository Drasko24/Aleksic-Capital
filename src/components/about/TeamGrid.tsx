'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { ageOn, type TeamMember } from '@/config/agency';
import { Icon } from '../ui/Icon';
import styles from './TeamGrid.module.css';

function yearsLabel(n: number): string {
  // Ijekavian/Montenegrin: 1 godina, 2–4 godine, 5+ godina.
  const last = n % 10;
  const word = n % 100 >= 11 && n % 100 <= 14 ? 'godina' : last === 1 ? 'godina' : last >= 2 && last <= 4 ? 'godine' : 'godina';
  return `${n} ${word}`;
}

/**
 * Large portraits. Pointer devices: name, age and experience slide up on hover or keyboard focus.
 * Touch devices: the first tap reveals them, a second tap opens the biography page.
 */
export function TeamGrid({ team }: { team: TeamMember[] }) {
  const [openSlug, setOpenSlug] = useState<string | null>(null);

  return (
    <ul role="list" className={styles.grid}>
      {team.map((member) => {
        const open = openSlug === member.slug;
        return (
          <li key={member.slug}>
            <Link
              href={`/tim/${member.slug}`}
              className={styles.card}
              data-open={open || undefined}
              aria-label={`${member.name}, ${member.role} — biografija`}
              onClick={(event) => {
                const touch = window.matchMedia('(hover: none)').matches;
                if (touch && !open) {
                  event.preventDefault();
                  setOpenSlug(member.slug);
                }
              }}
              onBlur={() => setOpenSlug((current) => (current === member.slug ? null : current))}
            >
              <Image
                src={member.photo.src}
                alt={member.photo.alt}
                fill
                sizes="(min-width: 640px) 384px, 92vw"
                quality={80}
                className={styles.image}
              />
              <span className={styles.caption}>
                <span className={styles.name}>{member.name}</span>
                <span className={styles.role}>{member.role}</span>
                <span className={styles.facts}>
                  <span>
                    <span className={`${styles.factValue} tabular`}>{ageOn(member.birthDate)}</span>
                    <span className={styles.factLabel}>godine</span>
                  </span>
                  <span>
                    <span className={`${styles.factValue} tabular`}>{yearsLabel(member.experienceYears)}</span>
                    <span className={styles.factLabel}>iskustva</span>
                  </span>
                </span>
                <span className={styles.more}>
                  Biografija
                  <Icon name="arrow-right" size={16} />
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
