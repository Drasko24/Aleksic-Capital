'use client';

import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { catalogHref, countActiveFilters, type CatalogScope } from '@/lib/properties/filters';
import type { Furnishing, PropertyKind, Structure } from '@/lib/properties/types';
import { Icon } from '../ui/Icon';
import segmented from '../ui/segmented.module.css';
import { useCatalog } from './CatalogProvider';
import { FilterDrawer } from './FilterDrawer';
import {
  amenityOptions,
  bathroomOptions,
  cityOptions,
  districtOptions,
  furnishingOptions,
  kindOptions,
  priceUnit,
  structureOptions,
} from './filterOptions';
import { NumberField } from './NumberField';
import styles from './FilterBar.module.css';

const SCOPES: { value: CatalogScope; label: string }[] = [
  { value: 'all', label: 'Sve' },
  { value: 'rent', label: 'Izdavanje' },
  { value: 'sale', label: 'Prodaja' },
];

/**
 * Catalog filter band.
 * Desktop: one row (offer type, city, neighbourhood, type, price range, "Više filtera")
 * with an expandable row of additional filters. Every change applies immediately via the URL.
 * Mobile: offer type plus a "Filteri" button that opens the full filter sheet.
 */
export function FilterBar({ totals }: { totals: Record<CatalogScope, number> }) {
  const id = useId();
  const { scope, filters, facets, update } = useCatalog();
  const advancedActive =
    Boolean(filters.areaMin || filters.areaMax || filters.structure || filters.furnishing || filters.bathroomsMin) ||
    filters.floorMin !== undefined ||
    filters.floorMax !== undefined ||
    filters.amenities.length > 0;
  const [expanded, setExpanded] = useState(advancedActive);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerButtonRef = useRef<HTMLButtonElement>(null);
  const active = countActiveFilters(scope === 'all' ? { ...filters, priceMin: undefined, priceMax: undefined } : filters);
  const districts = districtOptions(facets, filters.city);
  const unit = priceUnit(scope);
  const priceHint = `${id}-price-hint`;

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
                <span className={`${segmented.count} tabular`}>{totals[s.value]}</span>
              </Link>
            ))}
          </nav>

          <div className={styles.inline}>
            <div className={styles.control}>
              <label htmlFor={`${id}-city`} className="visually-hidden">
                Grad
              </label>
              <select
                id={`${id}-city`}
                className={styles.select}
                value={filters.city ?? ''}
                onChange={(e) => update({ city: e.target.value || undefined, district: undefined })}
              >
                <option value="">Svi gradovi</option>
                {cityOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.control}>
              <label htmlFor={`${id}-district`} className="visually-hidden">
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
            </div>
            <div className={styles.control}>
              <label htmlFor={`${id}-kind`} className="visually-hidden">
                Tip nekretnine
              </label>
              <select
                id={`${id}-kind`}
                className={styles.select}
                value={filters.kind ?? ''}
                onChange={(e) => update({ kind: (e.target.value || undefined) as PropertyKind | undefined })}
              >
                <option value="">Svi tipovi</option>
                {kindOptions(facets).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={`${styles.control} ${styles.price}`}>
              <NumberField
                id={`${id}-price-min`}
                label={`Cijena od (${unit})`}
                placeholder={`od ${unit}`}
                className={styles.input}
                value={scope === 'all' ? undefined : filters.priceMin}
                disabled={scope === 'all'}
                describedBy={scope === 'all' ? priceHint : undefined}
                onCommit={(priceMin) => update({ priceMin })}
              />
            </div>
            <div className={`${styles.control} ${styles.price}`}>
              <NumberField
                id={`${id}-price-max`}
                label={`Cijena do (${unit})`}
                placeholder={`do ${unit}`}
                className={styles.input}
                value={scope === 'all' ? undefined : filters.priceMax}
                disabled={scope === 'all'}
                describedBy={scope === 'all' ? priceHint : undefined}
                onCommit={(priceMax) => update({ priceMax })}
              />
            </div>
            <button
              type="button"
              className={styles.more}
              aria-expanded={expanded}
              aria-controls={`${id}-more`}
              onClick={() => setExpanded((v) => !v)}
            >
              <Icon name={expanded ? 'minus' : 'plus'} size={18} />
              {expanded ? 'Manje filtera' : 'Više filtera'}
            </button>
          </div>

          <button
            ref={drawerButtonRef}
            type="button"
            className={styles.drawerButton}
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
          >
            <Icon name="sliders" size={20} />
            Filteri
            {active > 0 && (
              <span className={`${styles.badge} tabular`}>
                {active}
                <span className="visually-hidden"> aktivnih</span>
              </span>
            )}
          </button>
        </div>

        {scope === 'all' && (
          <p id={priceHint} className={styles.hint}>
            Filter cijene dostupan je nakon izbora prodaje ili izdavanja, jer se kupovne i mjesečne cijene ne
            porede.
          </p>
        )}

        <div
          id={`${id}-more`}
          className={styles.moreRow}
          role="group"
          aria-label="Dodatni filteri"
          hidden={!expanded}
        >
          <fieldset className={styles.group}>
            <legend className={styles.groupLabel}>Površina (m²)</legend>
            <div className={styles.pair}>
              <NumberField
                id={`${id}-area-min`}
                label="Površina od (m²)"
                placeholder="od"
                className={styles.input}
                value={filters.areaMin}
                onCommit={(areaMin) => update({ areaMin })}
              />
              <NumberField
                id={`${id}-area-max`}
                label="Površina do (m²)"
                placeholder="do"
                className={styles.input}
                value={filters.areaMax}
                onCommit={(areaMax) => update({ areaMax })}
              />
            </div>
          </fieldset>
          <div className={styles.group}>
            <label htmlFor={`${id}-structure`} className={styles.groupLabel}>
              Broj soba
            </label>
            <select
              id={`${id}-structure`}
              className={styles.select}
              value={filters.structure ?? ''}
              onChange={(e) => update({ structure: (e.target.value || undefined) as Structure | undefined })}
            >
              <option value="">Sve strukture</option>
              {structureOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.group}>
            <label htmlFor={`${id}-furnishing`} className={styles.groupLabel}>
              Namještenost
            </label>
            <select
              id={`${id}-furnishing`}
              className={styles.select}
              value={filters.furnishing ?? ''}
              onChange={(e) => update({ furnishing: (e.target.value || undefined) as Furnishing | undefined })}
            >
              <option value="">Svejedno</option>
              {furnishingOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <fieldset className={styles.group}>
            <legend className={styles.groupLabel}>Sprat</legend>
            <div className={styles.pair}>
              <NumberField
                id={`${id}-floor-min`}
                label="Sprat od (0 = prizemlje)"
                placeholder="od"
                className={styles.input}
                value={filters.floorMin}
                allowZero
                onCommit={(floorMin) => update({ floorMin })}
              />
              <NumberField
                id={`${id}-floor-max`}
                label="Sprat do (0 = prizemlje)"
                placeholder="do"
                className={styles.input}
                value={filters.floorMax}
                allowZero
                onCommit={(floorMax) => update({ floorMax })}
              />
            </div>
          </fieldset>
          <div className={styles.group}>
            <label htmlFor={`${id}-bathrooms`} className={styles.groupLabel}>
              Kupatila
            </label>
            <select
              id={`${id}-bathrooms`}
              className={styles.select}
              value={filters.bathroomsMin ?? ''}
              onChange={(e) => update({ bathroomsMin: e.target.value ? Number(e.target.value) : undefined })}
            >
              <option value="">Svejedno</option>
              {bathroomOptions(facets).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <fieldset className={`${styles.group} ${styles.amenities}`}>
            <legend className={styles.groupLabel}>Pogodnosti</legend>
            <div className={styles.checks}>
              {amenityOptions.map((o) => (
                <label key={o.value} className={styles.check}>
                  <input
                    type="checkbox"
                    checked={filters.amenities.includes(o.value)}
                    onChange={(e) =>
                      update({
                        amenities: e.target.checked
                          ? [...filters.amenities, o.value]
                          : filters.amenities.filter((a) => a !== o.value),
                      })
                    }
                  />
                  {o.label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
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
