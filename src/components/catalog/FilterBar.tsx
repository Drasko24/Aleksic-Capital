'use client';

import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { messages } from '@/i18n';
import { formatNumber } from '@/lib/format';
import { catalogHref, countActiveFilters, typeSupports, type CatalogScope } from '@/lib/properties/filters';
import type { Structure } from '@/lib/properties/types';
import { Icon } from '../ui/Icon';
import segmented from '../ui/segmented.module.css';
import { ActiveFilters } from './ActiveFilters';
import { useCatalog } from './CatalogProvider';
import { FilterDrawer } from './FilterDrawer';
import { cityOptions, districtOptions, structureOptions } from './filterOptions';
import { PRICE_PRESETS, findPreset } from './filterPresets';
import styles from './FilterBar.module.css';

const SCOPES: { value: CatalogScope; label: string }[] = [
  { value: 'all', label: 'Sve' },
  { value: 'rent', label: 'Izdavanje' },
  { value: 'sale', label: 'Prodaja' },
];

const rangeText = (min: number | undefined, max: number | undefined, unit: string) =>
  min !== undefined && max !== undefined
    ? `${formatNumber(min)}–${formatNumber(max)} ${unit}`
    : min !== undefined
      ? `Od ${formatNumber(min)} ${unit}`
      : `Do ${formatNumber(max!)} ${unit}`;

/**
 * Catalog filter bar.
 * Desktop: one compact row — offer type, Grad, Naselje, Struktura, Cijena and "Svi filteri (N)" —
 * with the active filters as removable chips beneath it. Everything else lives in the slide-over.
 * Mobile: offer type plus a "Filteri" button that opens the bottom sheet.
 * Every quick control applies immediately through the URL.
 */
export function FilterBar() {
  const id = useId();
  const { scope, filters, facets, update } = useCatalog();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerButtonRef = useRef<HTMLButtonElement>(null);
  const onlyCity = facets.cities.length === 1;
  const active = countActiveFilters({ ...(scope === 'all' ? { ...filters, priceMin: undefined, priceMax: undefined } : filters), ...(onlyCity && { city: undefined, district: undefined }) });
  const districts = districtOptions(facets, filters.city);
  const showStructure = typeSupports(filters.propertyType, 'structure');

  const priceLocked = scope === 'all';
  const presets = PRICE_PRESETS[scope === 'sale' ? 'sale' : 'rent'];
  const hasPrice = filters.priceMin !== undefined || filters.priceMax !== undefined;
  const pricePreset = findPreset(presets, filters.priceMin, filters.priceMax);
  const priceValue = !hasPrice ? '' : pricePreset ? presets.indexOf(pricePreset).toString() : 'custom';

  return (
    <div className={styles.band}>
      <div className="container">
        <div className={styles.row}>
          <nav aria-label="Vrsta ponude" className={`${segmented.track} ${styles.scopes}`}>
            {SCOPES.map((s) => (
              <Link
                key={s.value}
                href={catalogHref(s.value, {
                  ...filters,
                  page: 1,
                  // Price scales differ between sales and monthly rentals.
                  ...(s.value !== scope && { priceMin: undefined, priceMax: undefined }),
                })}
                className={segmented.link}
                aria-current={s.value === scope ? 'page' : undefined}
                scroll={false}
              >
                {s.label}
              </Link>
            ))}
          </nav>

          <div className={styles.fields}>
            <div className={styles.field}>
              <label htmlFor={`${id}-city`} className={styles.label}>
                Grad
              </label>
              <select
                id={`${id}-city`}
                className={styles.select}
                value={filters.city ?? ''}
                onChange={(e) => update({ city: e.target.value || undefined, district: undefined })}
              >
                {facets.cities.length !== 1 && <option value="">Svi gradovi</option>}
                {cityOptions(facets).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <Icon name="chevron-down" size={16} className={styles.chevron} />
            </div>

            <div className={styles.field}>
              <label htmlFor={`${id}-district`} className={styles.label}>
                Naselje
              </label>
              <select
                id={`${id}-district`}
                className={styles.select}
                value={filters.district ?? ''}
                disabled={!districts.length}
                title={!filters.city ? 'Najprije izaberite grad' : undefined}
                onChange={(e) => update({ district: e.target.value || undefined })}
              >
                <option value="">Sva naselja</option>
                {districts.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <Icon name="chevron-down" size={16} className={styles.chevron} />
            </div>

            {showStructure && (
              <div className={styles.field}>
                <label htmlFor={`${id}-structure`} className={styles.label}>
                  Struktura
                </label>
                <select
                  id={`${id}-structure`}
                  className={styles.select}
                  value={filters.structures.length > 1 ? 'multiple' : (filters.structures[0] ?? '')}
                  onChange={(e) => update({ structures: e.target.value ? [e.target.value as Structure] : [] })}
                >
                  <option value="">Sve strukture</option>
                  {filters.structures.length > 1 && (
                    <option value="multiple">Više struktura ({filters.structures.length})</option>
                  )}
                  {structureOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {messages.structure[o.value]}
                    </option>
                  ))}
                </select>
                <Icon name="chevron-down" size={16} className={styles.chevron} />
              </div>
            )}

            <div className={styles.field}>
              <label htmlFor={`${id}-price`} className={styles.label}>
                Cijena
              </label>
              <select
                id={`${id}-price`}
                className={styles.select}
                value={priceLocked ? '' : priceValue}
                disabled={priceLocked}
                title={priceLocked ? 'Izaberite Prodaja ili Izdavanje' : undefined}
                onChange={(e) => {
                  const preset = presets[Number(e.target.value)];
                  update(
                    e.target.value === '' || !preset
                      ? { priceMin: undefined, priceMax: undefined }
                      : { priceMin: preset.min, priceMax: preset.max },
                  );
                }}
              >
                <option value="">{priceLocked ? 'Izaberite ponudu' : 'Bilo koja'}</option>
                {presets.map((p, i) => (
                  <option key={p.label} value={i}>
                    {p.label}
                  </option>
                ))}
                {priceValue === 'custom' && (
                  <option value="custom" disabled>
                    {rangeText(filters.priceMin, filters.priceMax, '€')}
                  </option>
                )}
              </select>
              <Icon name="chevron-down" size={16} className={styles.chevron} />
            </div>
          </div>

          <button
            ref={drawerButtonRef}
            type="button"
            className={styles.allFilters}
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
          >
            <Icon name="sliders" size={18} />
            <span>
              Svi filteri
              {active > 0 && (
                <>
                  {' '}
                  <span className="tabular">({active})</span>
                  <span className="visually-hidden"> aktivnih</span>
                </>
              )}
            </span>
          </button>
        </div>

        <ActiveFilters />
      </div>

      <FilterDrawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          drawerButtonRef.current?.focus();
        }}
      />
    </div>
  );
}
