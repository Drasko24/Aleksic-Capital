'use client';

import { useRouter } from 'next/navigation';
import { useId, useMemo, useState } from 'react';
import { cities } from '@/data/locations';
import { messages } from '@/i18n';
import { formatNumber } from '@/lib/format';
import { buildFacets } from '@/lib/properties/facets';
import {
  KIND_SLUGS,
  PARAM,
  catalogHref,
  filtersForScope,
  matchesFilters,
  matchesScope,
  type CatalogScope,
  type FilterableProperty,
  type PropertyFilters,
} from '@/lib/properties/filters';
import type { PropertyKind, TransactionType } from '@/lib/properties/types';
import { Icon } from '../ui/Icon';
import segmented from '../ui/segmented.module.css';
import { BUDGET_PRESETS } from './budget';
import styles from './SearchStrip.module.css';

const SCOPES: { value: CatalogScope; label: string; param: string }[] = [
  { value: 'all', label: 'Sve', param: 'sve' },
  { value: 'rent', label: messages.transaction.rent, param: 'izdavanje' },
  { value: 'sale', label: messages.transaction.sale, param: 'prodaja' },
];

const priceLabel = (amount: number, transaction: TransactionType) =>
  `${formatNumber(amount)} €${transaction === 'rent' ? messages.property.perMonthSuffix : ''}`;

/**
 * Homepage search panel (one row on desktop, 2×2 grid on mobile).
 *
 * A GET form to /nekretnine, which forwards to /prodaja or /izdavanje (or lists both
 * for "Sve"), so it also works without JavaScript. With JavaScript the button shows
 * the live number of matching listings, computed from the same filter logic as the catalog.
 *
 * Hydration: Chrome on iOS injects `__gcruniqueid` / `__gcrchildframeremotetoken` attributes into
 * form controls (its Autofill bridge) before React hydrates. They are not part of the React tree,
 * so the controls below opt out of the attribute check with `suppressHydrationWarning` (this only
 * ignores attribute differences on that element, not its children).
 *
 * Prices: sale and rental prices use different scales. With "Sve" selected the price
 * options are grouped by offer type and choosing one switches the selector to that type,
 * so a monthly rent is never compared with a purchase price.
 */
export function SearchStrip({ index }: { index: FilterableProperty[] }) {
  const id = useId();
  const router = useRouter();
  const facets = useMemo(() => buildFacets(index), [index]);
  const [scope, setScope] = useState<CatalogScope>('all');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [kind, setKind] = useState<PropertyKind | ''>('');
  const [priceMax, setPriceMax] = useState<number | undefined>();

  const districts = city ? (facets.districtsByCity[city] ?? []) : [];
  const filters: PropertyFilters = {
    city: city || undefined,
    district: district || undefined,
    kind: kind || undefined,
    priceMax,
    amenities: [],
    sort: 'newest',
    page: 1,
  };
  const applied = filtersForScope(filters, scope);
  const count = index.filter((p) => matchesScope(p, scope) && matchesFilters(p, applied)).length;

  const changeScope = (next: CatalogScope) => {
    if (next !== scope) setPriceMax(undefined);
    setScope(next);
  };

  const changePrice = (value: string) => {
    if (!value) return setPriceMax(undefined);
    const [transaction, amount] = value.includes(':') ? value.split(':') : [scope, value];
    if (transaction === 'sale' || transaction === 'rent') setScope(transaction);
    setPriceMax(Number(amount));
  };

  const priceValue = priceMax ? (scope === 'all' ? '' : String(priceMax)) : '';

  return (
    <form
      className={styles.panel}
      action="/nekretnine"
      method="get"
      role="search"
      aria-label="Pretraga nekretnina"
      onSubmit={(event) => {
        event.preventDefault();
        router.push(catalogHref(scope, filters));
      }}
    >
      <fieldset className={styles.transaction}>
        <legend className="visually-hidden">Vrsta ponude</legend>
        <div className={`${segmented.track} ${styles.segments}`}>
          {SCOPES.map((option) => (
            <label key={option.value} className={segmented.option}>
              <input
                suppressHydrationWarning
                type="radio"
                name={PARAM.transaction}
                value={option.param}
                checked={scope === option.value}
                onChange={() => changeScope(option.value)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className={styles.field}>
        <label htmlFor={`${id}-city`} className={styles.label}>
          Grad
        </label>
        <select
          suppressHydrationWarning
          id={`${id}-city`}
          name={PARAM.city}
          className={styles.select}
          value={city}
          onChange={(e) => {
            setCity(e.target.value);
            setDistrict('');
          }}
        >
          <option value="">Svi gradovi</option>
          {cities.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <Icon name="chevron-down" size={18} className={styles.chevron} />
      </div>

      <div className={styles.field}>
        <label htmlFor={`${id}-district`} className={styles.label}>
          Naselje
        </label>
        <select
          suppressHydrationWarning
          id={`${id}-district`}
          name={PARAM.district}
          className={styles.select}
          value={district}
          disabled={!districts.length}
          aria-describedby={!city ? `${id}-district-hint` : undefined}
          onChange={(e) => setDistrict(e.target.value)}
        >
          <option value="">Sva naselja</option>
          {districts.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        {!city && (
          <span id={`${id}-district-hint`} className="visually-hidden">
            Najprije izaberite grad.
          </span>
        )}
        <Icon name="chevron-down" size={18} className={styles.chevron} />
      </div>

      <div className={styles.field}>
        <label htmlFor={`${id}-kind`} className={styles.label}>
          Tip
        </label>
        <select
          suppressHydrationWarning
          id={`${id}-kind`}
          name={PARAM.kind}
          className={styles.select}
          value={kind ? KIND_SLUGS[kind] : ''}
          onChange={(e) => {
            const next = (Object.keys(KIND_SLUGS) as PropertyKind[]).find((k) => KIND_SLUGS[k] === e.target.value);
            setKind(next ?? '');
          }}
        >
          <option value="">Svi tipovi</option>
          {facets.kinds.map((k) => (
            <option key={k} value={KIND_SLUGS[k]}>
              {messages.kind[k]}
            </option>
          ))}
        </select>
        <Icon name="chevron-down" size={18} className={styles.chevron} />
      </div>

      <div className={styles.field}>
        <label htmlFor={`${id}-price`} className={styles.label}>
          Cijena do
        </label>
        <select
          suppressHydrationWarning
          id={`${id}-price`}
          name={PARAM.priceMax}
          className={styles.select}
          value={priceValue}
          onChange={(e) => changePrice(e.target.value)}
        >
          <option value="">Bilo koja</option>
          {scope === 'all' ? (
            (['sale', 'rent'] as const).map((t) => (
              <optgroup key={t} label={t === 'sale' ? 'Prodaja' : 'Izdavanje (mjesečno)'}>
                {BUDGET_PRESETS[t].map((amount) => (
                  <option key={amount} value={`${t}:${amount}`}>
                    {priceLabel(amount, t)}
                  </option>
                ))}
              </optgroup>
            ))
          ) : (
            BUDGET_PRESETS[scope].map((amount) => (
              <option key={amount} value={amount}>
                {priceLabel(amount, scope)}
              </option>
            ))
          )}
        </select>
        <Icon name="chevron-down" size={18} className={styles.chevron} />
      </div>

      <div className={styles.go}>
        <button type="submit" className={styles.submit}>
          <span>Pretraži</span>
          <span className={`${styles.count} tabular`} aria-live="polite">
            ({count})<span className="visually-hidden"> rezultata</span>
          </span>
          <Icon name="arrow-right" size={18} className={styles.arrow} />
        </button>
      </div>
    </form>
  );
}
