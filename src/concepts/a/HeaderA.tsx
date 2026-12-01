'use client';

import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { mainNavigation } from '@/config/navigation';
import { useSavedIds } from '@/lib/saved/store';
import { ConceptMenu } from '../shared/ConceptMenu';
import styles from './ConceptA.module.css';

function Wordmark() {
  return (
    <span className={styles.wordmark}>
      Aleksić <em>Capital</em>
    </span>
  );
}

export function HeaderA() {
  const saved = useSavedIds().length;
  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <Link href="/koncepti/a" className={styles.brand} aria-label="Aleksić Capital — naslovna">
          <Wordmark />
        </Link>
        <nav aria-label="Glavna navigacija" className={styles.nav}>
          <ul role="list">
            {mainNavigation.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={styles.navLink}
                  aria-current={item.href === '/' ? 'page' : undefined}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className={styles.headerActions}>
          <Link href="/sacuvano" className={styles.savedButton} aria-label={`Sačuvano${saved ? ` (${saved})` : ''}`}>
            <Icon name="heart" size={20} filled={saved > 0} />
            {saved > 0 && <span className={styles.savedCount}>{saved}</span>}
          </Link>
          <Link href="/kontakt" className={styles.headerCta}>
            Kontakt
          </Link>
          <ConceptMenu buttonClassName={styles.menuButton} wordmark={<Wordmark />} />
        </div>
      </div>
    </header>
  );
}
