'use client';

import { useId, useState } from 'react';
import { cities } from '@/data/locations';
import { messages } from '@/i18n';
import { formatNumber } from '@/lib/format';
import { PARAM, STRUCTURE_SLUGS } from '@/lib/properties/filters';
import type { Structure, TransactionType } from '@/lib/properties/types';
import { Icon } from '../ui/Icon';
import { BUDGET_PRESETS } from './budget';
import styles from './SearchStrip.module.css';

/**
 * Compact homepage search. A plain GET form to /nekretnine, which redirects to
 * /prodaja or /izdavanje with the remaining params — works without JavaScript.
 */
export function SearchStrip() {
  const id = useId();
  const [transaction, setTransaction] = useState<TransactionType>('sale');

  return (
    <section className={styles.wrapper} aria-label="Pretraga nekretnina">
      <div className="container">
        <form className={styles.strip} action="/nekretnine" method="get" role="search">
          <fieldset className={styles.transaction}>
            <legend className="visually-hidden">Vrsta ponude</legend>
            {(['sale', 'rent'] as const).map((value) => (
              <label key={value} className={styles.segment}>
                <input
                  type="radio"
                  name="transakcija"
                  value={value === 'sale' ? 'prodaja' : 'izdavanje'}
                  checked={transaction === value}
                  onChange={() => setTransaction(value)}
                />
                <span>{messages.transaction[value]}</span>
              </label>
            ))}
          </fieldset>

          <div className={styles.cell}>
            <label htmlFor={`${id}-city`} className={styles.label}>
              Lokacija
            </label>
            <select id={`${id}-city`} name={PARAM.city} className={styles.select} defaultValue="">
              <option value="">Svi gradovi</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.cell}>
            <label htmlFor={`${id}-structure`} className={styles.label}>
              Struktura
            </label>
            <select id={`${id}-structure`} name={PARAM.structure} className={styles.select} defaultValue="">
              <option value="">Sve strukture</option>
              {(Object.keys(STRUCTURE_SLUGS) as Structure[]).map((s) => (
                <option key={s} value={STRUCTURE_SLUGS[s]}>
                  {messages.structure[s]}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.cell}>
            <label htmlFor={`${id}-budget`} className={styles.label}>
              Budžet do
            </label>
            <select
              key={transaction}
              id={`${id}-budget`}
              name={PARAM.priceMax}
              className={styles.select}
              defaultValue=""
            >
              <option value="">Bez ograničenja</option>
              {BUDGET_PRESETS[transaction].map((amount) => (
                <option key={amount} value={amount}>
                  {formatNumber(amount)} €{transaction === 'rent' ? messages.property.perMonthSuffix : ''}
                </option>
              ))}
            </select>
          </div>

          <button type="submit" className={styles.submit}>
            Pretraži
            <Icon name="arrow-right" size={18} />
          </button>
        </form>
      </div>
    </section>
  );
}
