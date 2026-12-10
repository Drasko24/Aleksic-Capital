'use client';

import { Icon } from '../ui/Icon';
import { useCatalog } from './CatalogProvider';
import { describeActiveFilters } from './filterOptions';
import styles from './ActiveFilters.module.css';

/** Applied filters as removable tags, plus "Poništi sve". Renders nothing when no filter is active. */
export function ActiveFilters() {
  const { scope, filters, facets, update, reset } = useCatalog();
  const active = describeActiveFilters(filters, scope, facets);
  if (!active.length) return null;

  return (
    <div className={styles.wrap}>
      <h2 className="visually-hidden">Aktivni filteri</h2>
      <ul role="list" className={styles.list}>
        {active.map((f) => (
          <li key={f.key}>
            <button type="button" className={styles.tag} onClick={() => update(f.clear)}>
              {f.label}
              <Icon name="close" size={14} />
              <span className="visually-hidden"> — ukloni filter</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className={styles.reset} onClick={reset}>
        Poništi filtere
      </button>
    </div>
  );
}
