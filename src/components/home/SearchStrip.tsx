'use client';

import { useRouter } from 'next/navigation';
import { useId, useMemo, useState } from 'react';
import { cityIds, getCity } from '@/data/locations';
import { messages } from '@/i18n';
import { formatNumber } from '@/lib/format';
import { buildFacets, defaultCity } from '@/lib/properties/facets';
import {
  PARAM,
  PROPERTY_TYPE_SLUGS,
  STRUCTURE_SLUGS,
  catalogHref,
  matchesFilters,
  matchesScope,
  typeHasStructure,
  type CatalogScope,
  type FilterableProperty,
  type PropertyFilters,
} from '@/lib/properties/filters';
import type { PropertyType, Structure } from '@/lib/properties/types';
import { Icon } from '../ui/Icon';
import segmented from '../ui/segmented.module.css';
import { BUDGET_CHIPS, budgetTransactionFor, type BudgetChip } from './budget';
import styles from './SearchStrip.module.css';

const SCOPES: { value: CatalogScope; label: string; param: string }[] = [
  { value: 'all', label: 'Sve', param: 'sve' },
  { value: 'rent', label: messages.transaction.rent, param: 'izdavanje' },
  { value: 'sale', label: messages.transaction.sale, param: 'prodaja' },
];

const TYPES = Object.keys(PROPERTY_TYPE_SLUGS) as PropertyType[];

const STRUCTURE_CHIPS: { value: Structure; label: string }[] = [
  { value: 'studio', label: 'Garsonjera' },
  { value: 'one-bedroom', label: 'Jednosoban' },
  { value: 'two-bedroom', label: 'Dvosoban' },
  { value: 'three-bedroom', label: 'Trosoban' },
  { value: 'four-plus', label: '4+' },
];

const chipLabel = (chip: BudgetChip) => `${formatNumber(chip.amount)}${chip.bound === 'min' ? '+' : ''} €`;

function Chip({ active, label, hint, onToggle }: { active: boolean; label: string; hint?: string; onToggle: () => void }) {
  return (
    <button type="button" className={styles.chip} aria-pressed={active} onClick={onToggle}>
      <span aria-hidden={hint ? true : undefined}>{label}</span>
      {hint && <span className="visually-hidden">{hint}</span>}
      {active && <Icon name="close" size={12} className={styles.chipClose} />}
    </button>
  );
}

/**
 * Homepage search panel.
 *
 * Desktop: upper row (tabs | Grad | Naselje | Tip | button) and a lower row with
 * Struktura chips (multi-select, OR) and Cijena do chips (single select).
 * Mobile: tabs → structure chips → price chips → 2×2 grid (Grad, Naselje, Tip, button).
 *
 * A GET form to /nekretnine, so it degrades without JavaScript. With JavaScript the button shows
 * the live number of matching listings, computed with the same filter functions as the catalog.
 *
 * Filter groups combine with AND; structures combine with OR. Price chips are maximum prices,
 * except the last chip of each list, which is a minimum. Rent and sale use different price scales:
 * under "Sve" the rental chips are shown and filter rentals only (the search then opens /izdavanje),
 * and switching to an incompatible tab resets the price.
 *
 * Hydration: Chrome on iOS injects `__gcruniqueid` / `__gcrchildframeremotetoken` attributes into
 * form controls before React hydrates, so the controls opt out with `suppressHydrationWarning`.
 */
export function SearchStrip({ index }: { index: FilterableProperty[] }) {
  const id = useId();
  const router = useRouter();
  const facets = useMemo(() => buildFacets(index, cityIds), [index]);
  const onlyCity = defaultCity(facets) ?? '';
  const [scope, setScope] = useState<CatalogScope>('all');
  const [city, setCity] = useState(onlyCity);
  const [district, setDistrict] = useState('');
  const [type, setType] = useState<PropertyType | ''>('');
  const [structures, setStructures] = useState<Structure[]>([]);
  const [price, setPrice] = useState<BudgetChip | undefined>();

  const districts = city ? (facets.districtsByCity[city] ?? []) : [];
  const showStructure = typeHasStructure(type || undefined);
  const priceTransaction = budgetTransactionFor(scope);
  // A selected rental price narrows "Sve" to rentals.
  const effectiveScope: CatalogScope = scope === 'all' && price ? 'rent' : scope;

  const filters: PropertyFilters = {
    city: city || undefined,
    district: district || undefined,
    propertyType: type || undefined,
    structures: showStructure ? structures : [],
    priceMax: price?.bound === 'max' ? price.amount : undefined,
    priceMin: price?.bound === 'min' ? price.amount : undefined,
    amenities: [],
    sort: 'newest',
    page: 1,
  };
  const count = index.filter((p) => matchesScope(p, effectiveScope) && matchesFilters(p, filters)).length;
  const dirty = scope !== 'all' || Boolean((city && city !== onlyCity) || district || type || structures.length || price);

  const changeScope = (next: CatalogScope) => {
    if (budgetTransactionFor(next) !== priceTransaction) setPrice(undefined);
    setScope(next);
  };

  const changeType = (next: PropertyType | '') => {
    setType(next);
    if (!typeHasStructure(next || undefined)) setStructures([]);
  };

  const toggleStructure = (value: Structure) =>
    setStructures((current) => (current.includes(value) ? current.filter((s) => s !== value) : [...current, value]));

  const togglePrice = (chip: BudgetChip) =>
    setPrice((current) => (current?.amount === chip.amount && current.bound === chip.bound ? undefined : chip));

  const reset = () => {
    setScope('all');
    setCity(onlyCity);
    setDistrict('');
    setType('');
    setStructures([]);
    setPrice(undefined);
  };

  return (
    <form
      className={styles.panel}
      action="/nekretnine"
      method="get"
      role="search"
      aria-label="Pretraga nekretnina"
      onSubmit={(event) => {
        event.preventDefault();
        router.push(catalogHref(effectiveScope, filters));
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

      <div className={styles.chips}>
        {showStructure && (
          <div className={styles.chipGroup} role="group" aria-labelledby={`${id}-structure`}>
            <span id={`${id}-structure`} className={styles.chipLabel}>
              Struktura
            </span>
            <div className={styles.chipRow}>
              {STRUCTURE_CHIPS.map((chip) => (
                <Chip
                  key={chip.value}
                  active={structures.includes(chip.value)}
                  label={chip.label}
                  hint={chip.value === 'four-plus' ? messages.structure[chip.value] : undefined}
                  onToggle={() => toggleStructure(chip.value)}
                />
              ))}
            </div>
          </div>
        )}
        <div className={`${styles.chipGroup} ${styles.priceGroup}`} role="group" aria-labelledby={`${id}-price`}>
          <span id={`${id}-price`} className={styles.chipLabel}>
            Cijena do
            {priceTransaction === 'rent' && <span className="visually-hidden"> (mjesečno)</span>}
          </span>
          <div className={styles.chipRow}>
            {BUDGET_CHIPS[priceTransaction].map((chip) => (
              <Chip
                key={`${chip.bound}${chip.amount}`}
                active={price?.amount === chip.amount && price.bound === chip.bound}
                label={chipLabel(chip)}
                hint={chip.bound === 'min' ? `od ${formatNumber(chip.amount)} €` : undefined}
                onToggle={() => togglePrice(chip)}
              />
            ))}
          </div>
          {dirty && (
            <button type="button" className={styles.reset} onClick={reset}>
              Poništi filtere
            </button>
          )}
        </div>
      </div>

      <div className={`${styles.field} ${styles.fieldCity}`}>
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
          {!onlyCity && <option value="">Svi gradovi</option>}
          {facets.cities.map((id) => (
            <option key={id} value={id}>
              {getCity(id)?.name ?? id}
            </option>
          ))}
        </select>
        <Icon name="chevron-down" size={18} className={styles.chevron} />
      </div>

      <div className={`${styles.field} ${styles.fieldDistrict}`}>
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

      <div className={`${styles.field} ${styles.fieldType}`}>
        <label htmlFor={`${id}-type`} className={styles.label}>
          Tip
        </label>
        <select
          suppressHydrationWarning
          id={`${id}-type`}
          name={PARAM.propertyType}
          className={styles.select}
          value={type ? PROPERTY_TYPE_SLUGS[type] : ''}
          onChange={(e) => changeType(TYPES.find((t) => PROPERTY_TYPE_SLUGS[t] === e.target.value) ?? '')}
        >
          <option value="">Svi tipovi</option>
          {TYPES.map((t) => (
            <option key={t} value={PROPERTY_TYPE_SLUGS[t]}>
              {messages.propertyType[t]}
            </option>
          ))}
        </select>
        <Icon name="chevron-down" size={18} className={styles.chevron} />
      </div>

      {showStructure && structures.length > 0 && (
        <input type="hidden" name={PARAM.structure} value={structures.map((s) => STRUCTURE_SLUGS[s]).join(',')} />
      )}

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
