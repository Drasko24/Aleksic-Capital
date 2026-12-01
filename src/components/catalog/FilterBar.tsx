'use client';

import { useId, useRef, useState } from 'react';
import { cities } from '@/data/locations';
import { messages } from '@/i18n';
import { formatNumber } from '@/lib/format';
import { STRUCTURE_SLUGS, countActiveFilters } from '@/lib/properties/filters';
import type { Structure, TransactionType } from '@/lib/properties/types';
import { BUDGET_PRESETS } from '../home/budget';
import { Icon } from '../ui/Icon';
import { useCatalog } from './CatalogProvider';
import { FilterDrawer } from './FilterDrawer';
import styles from './FilterBar.module.css';
import formStyles from '../ui/form.module.css';

const structures = Object.keys(STRUCTURE_SLUGS) as Structure[];

export function FilterBar({ transaction }: { transaction: TransactionType }) {
  const id = useId();
  const { filters, update } = useCatalog();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const active = countActiveFilters(filters);
  const presets = BUDGET_PRESETS[transaction];
  const budgetOptions =
    filters.priceMax && !presets.includes(filters.priceMax) ? [...presets, filters.priceMax].sort((a, b) => a - b) : presets;
  const suffix = transaction === 'rent' ? messages.property.perMonthSuffix : '';

  return (
    <div className={styles.bar}>
      <div className={styles.quick}>
        <div className={formStyles.field}>
          <label htmlFor={`${id}-city`} className={formStyles.label}>
            Lokacija
          </label>
          <select
            id={`${id}-city`}
            className={`${formStyles.control} ${formStyles.select}`}
            value={filters.city ?? ''}
            onChange={(e) => update({ city: e.target.value || undefined })}
          >
            <option value="">Svi gradovi</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className={formStyles.field}>
          <label htmlFor={`${id}-structure`} className={formStyles.label}>
            Struktura
          </label>
          <select
            id={`${id}-structure`}
            className={`${formStyles.control} ${formStyles.select}`}
            value={filters.structure ?? ''}
            onChange={(e) => update({ structure: (e.target.value || undefined) as Structure | undefined })}
          >
            <option value="">Sve strukture</option>
            {structures.map((s) => (
              <option key={s} value={s}>
                {messages.structure[s]}
              </option>
            ))}
          </select>
        </div>
        <div className={formStyles.field}>
          <label htmlFor={`${id}-budget`} className={formStyles.label}>
            Cijena do
          </label>
          <select
            id={`${id}-budget`}
            className={`${formStyles.control} ${formStyles.select}`}
            value={filters.priceMax ?? ''}
            onChange={(e) => update({ priceMax: e.target.value ? Number(e.target.value) : undefined })}
          >
            <option value="">Bez ograničenja</option>
            {budgetOptions.map((amount) => (
              <option key={amount} value={amount}>
                {formatNumber(amount)} €{suffix}
              </option>
            ))}
          </select>
        </div>
      </div>

      <button
        ref={triggerRef}
        type="button"
        className={styles.drawerButton}
        aria-haspopup="dialog"
        aria-expanded={drawerOpen}
        onClick={() => setDrawerOpen(true)}
      >
        <Icon name="sliders" size={20} />
        <span className={styles.drawerLabelMobile}>Filteri</span>
        <span className={styles.drawerLabelDesktop}>Svi filteri</span>
        {active > 0 && (
          <span className={`${styles.count} tabular`}>
            {active}
            <span className="visually-hidden"> aktivna filtera</span>
          </span>
        )}
      </button>

      <FilterDrawer
        open={drawerOpen}
        transaction={transaction}
        onClose={() => {
          setDrawerOpen(false);
          triggerRef.current?.focus();
        }}
      />
    </div>
  );
}
