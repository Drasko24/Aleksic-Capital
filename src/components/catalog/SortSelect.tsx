'use client';

import { useId } from 'react';
import { messages } from '@/i18n';
import type { SortOption } from '@/lib/properties/filters';
import { useCatalog } from './CatalogProvider';
import styles from './SortSelect.module.css';
import formStyles from '../ui/form.module.css';

export function SortSelect() {
  const id = useId();
  const { filters, update } = useCatalog();
  return (
    <div className={styles.sort}>
      <label htmlFor={id} className={styles.label}>
        Sortiranje
      </label>
      <select
        id={id}
        className={`${formStyles.control} ${formStyles.select} ${styles.select}`}
        value={filters.sort}
        onChange={(e) => update({ sort: e.target.value as SortOption })}
      >
        {(Object.keys(messages.sort) as SortOption[]).map((s) => (
          <option key={s} value={s}>
            {messages.sort[s]}
          </option>
        ))}
      </select>
    </div>
  );
}
