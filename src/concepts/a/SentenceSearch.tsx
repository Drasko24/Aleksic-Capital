'use client';

import { useState } from 'react';
import { BUDGET_PRESETS } from '@/components/home/budget';
import { Icon } from '@/components/ui/Icon';
import { cities } from '@/data/locations';
import { formatNumber } from '@/lib/format';
import { PARAM, STRUCTURE_SLUGS } from '@/lib/properties/filters';
import type { TransactionType } from '@/lib/properties/types';
import styles from './ConceptA.module.css';

const structureWords: Record<string, string> = {
  '': 'stan',
  garsonjera: 'garsonjeru',
  jednosoban: 'jednosoban stan',
  dvosoban: 'dvosoban stan',
  trosoban: 'trosoban stan',
  cetvorosoban: 'četvorosoban stan',
};

/**
 * Natural-language search: "Tražim [stan] za [kupovinu] u [gradu], do [budžet]."
 * Plain GET form to /nekretnine (works without JavaScript). Every select has
 * its own accessible label; the surrounding words are presentational.
 */
export function SentenceSearch() {
  const [transaction, setTransaction] = useState<TransactionType>('sale');
  return (
    <form action="/nekretnine" method="get" role="search" aria-label="Pretraga stanova" className={styles.search}>
      <p className={styles.sentence}>
        <span className={styles.seg}>
        <span aria-hidden="true">Tražim </span>
        <label className="visually-hidden" htmlFor="a-structure">
          Struktura
        </label>
        <select id="a-structure" name={PARAM.structure} className={styles.inlineSelect} defaultValue="">
          {['', ...Object.values(STRUCTURE_SLUGS)].map((slug) => (
            <option key={slug} value={slug}>
              {structureWords[slug]}
            </option>
          ))}
        </select>
        </span>{' '}
        <span className={styles.seg}>
        <span aria-hidden="true">za </span>
        <label className="visually-hidden" htmlFor="a-transaction">
          Vrsta ponude
        </label>
        <select
          id="a-transaction"
          name="transakcija"
          className={styles.inlineSelect}
          value={transaction === 'sale' ? 'prodaja' : 'izdavanje'}
          onChange={(e) => setTransaction(e.target.value === 'izdavanje' ? 'rent' : 'sale')}
        >
          <option value="prodaja">kupovinu</option>
          <option value="izdavanje">dugoročni zakup</option>
        </select>
        </span>{' '}
        <span className={styles.seg}>
        <span aria-hidden="true">u </span>
        <label className="visually-hidden" htmlFor="a-city">
          Lokacija
        </label>
        <select id="a-city" name={PARAM.city} className={styles.inlineSelect} defaultValue="">
          <option value="">bilo kom gradu</option>
          {cities.map((c) => (
            <option key={c.id} value={c.id}>
              {c.locative.replace(/^u /, '')}
            </option>
          ))}
        </select>
        <span aria-hidden="true">,</span>
        </span>{' '}
        <span className={styles.seg}>
        <label className="visually-hidden" htmlFor="a-budget">
          Budžet do
        </label>
        <select key={transaction} id="a-budget" name={PARAM.priceMax} className={styles.inlineSelect} defaultValue="">
          <option value="">bez limita cijene</option>
          {BUDGET_PRESETS[transaction].map((v) => (
            <option key={v} value={v}>
              do {formatNumber(v)} €{transaction === 'rent' ? ' mjesečno' : ''}
            </option>
          ))}
        </select>
        <span aria-hidden="true">.</span>
        </span>
      </p>
      <button type="submit" className={styles.searchButton}>
        Pronađi stan
        <Icon name="arrow-right" size={18} />
      </button>
    </form>
  );
}
