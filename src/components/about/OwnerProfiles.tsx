import Image from 'next/image';
import type { Owner } from '@/config/agency';
import styles from './OwnerProfiles.module.css';

/**
 * Owner profiles. Renders authentic portraits and biographies from
 * src/config/agency.ts → owners. Until they are supplied, shows neutral
 * frames that are explicitly marked as pending (no invented people).
 */
export function OwnerProfiles({ owners, pendingNote }: { owners: Owner[]; pendingNote: string }) {
  if (owners.length === 0) {
    return (
      <div className={styles.pending}>
        <p className={styles.pendingNote}>{pendingNote}</p>
        <ul role="list" className={`${styles.grid} ${styles.pendingFrames}`} aria-label="Profili vlasnika — u pripremi">
          {[0, 1].map((i) => (
            <li key={i} className={styles.profile}>
              <div className={`${styles.portrait} ${styles.placeholder}`} aria-hidden="true">
                <span>Fotografija u pripremi</span>
              </div>
              <div className={styles.lines} aria-hidden="true">
                <span />
                <span />
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <ul role="list" className={styles.grid}>
      {owners.map((owner) => (
        <li key={owner.name} className={styles.profile}>
          <div className={styles.portrait}>
            {owner.photo && (
              <Image
                src={owner.photo.src}
                alt={owner.photo.alt}
                fill
                sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 92vw"
                className={styles.image}
              />
            )}
          </div>
          <div className={styles.text}>
            <h3 className={styles.name}>{owner.name}</h3>
            <p className={styles.role}>{owner.role}</p>
            {owner.bio.map((p) => (
              <p key={p} className={styles.bio}>
                {p}
              </p>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}
