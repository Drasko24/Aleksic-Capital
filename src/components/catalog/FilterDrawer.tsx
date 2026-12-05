'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { plural } from '@/lib/format';
import type { AmenityFilter, PropertyFilters } from '@/lib/properties/filters';
import type { Furnishing, PropertyKind, Structure } from '@/lib/properties/types';
import { buttonClass } from '../ui/button';
import { Icon } from '../ui/Icon';
import { useCatalog } from './CatalogProvider';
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
import styles from './FilterDrawer.module.css';
import formStyles from '../ui/form.module.css';

type Draft = Omit<PropertyFilters, 'sort' | 'page'>;

const toNumber = (value: string, allowZero = false) => {
  const digits = value.replace(/\D/g, '');
  if (!digits) return undefined;
  const n = Number(digits);
  return n > 0 || (allowZero && n === 0) ? n : undefined;
};

const show = (n: number | undefined) => (n === undefined ? '' : String(n));

/**
 * Full filter sheet (used below 1024px). Changes are collected in a draft and applied
 * together; the apply button shows the live number of matching listings.
 */
export function FilterDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { scope, filters, facets, update, countMatches } = useCatalog();
  const [draft, setDraft] = useState<Draft>(filters);

  // Start each session from the applied filters.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDraft(filters);
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const toggleAmenity = (amenity: AmenityFilter) =>
    setDraft((d) => ({
      ...d,
      amenities: d.amenities.includes(amenity) ? d.amenities.filter((a) => a !== amenity) : [...d.amenities, amenity],
    }));

  const count = countMatches({ ...draft, sort: filters.sort, page: 1 });
  const districts = districtOptions(facets, draft.city);
  const unit = priceUnit(scope);
  const select = `${formStyles.control} ${formStyles.select}`;

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        className={styles.panel}
        onSubmit={(e) => {
          e.preventDefault();
          update({ ...draft });
          onClose();
        }}
      >
        <header className={styles.header}>
          <h2 id={`${id}-title`} className={styles.title}>
            Filteri
          </h2>
          <button type="button" className={styles.close} onClick={onClose}>
            <Icon name="close" size={22} />
            <span className="visually-hidden">Zatvori filtere</span>
          </button>
        </header>

        <div className={styles.body}>
          <div className={styles.grid}>
            <div className={formStyles.field}>
              <label htmlFor={`${id}-city`} className={formStyles.label}>
                Grad
              </label>
              <select
                id={`${id}-city`}
                className={select}
                value={draft.city ?? ''}
                onChange={(e) => setDraft((d) => ({ ...d, city: e.target.value || undefined, district: undefined }))}
              >
                <option value="">Svi gradovi</option>
                {cityOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={formStyles.field}>
              <label htmlFor={`${id}-district`} className={formStyles.label}>
                Naselje
              </label>
              <select
                id={`${id}-district`}
                className={select}
                value={draft.district ?? ''}
                disabled={!districts.length}
                onChange={(e) => set('district', e.target.value || undefined)}
              >
                <option value="">{draft.city ? 'Sva naselja' : 'Izaberite grad'}</option>
                {districts.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={formStyles.field}>
              <label htmlFor={`${id}-kind`} className={formStyles.label}>
                Tip nekretnine
              </label>
              <select
                id={`${id}-kind`}
                className={select}
                value={draft.kind ?? ''}
                onChange={(e) => set('kind', (e.target.value || undefined) as PropertyKind | undefined)}
              >
                <option value="">Svi tipovi</option>
                {kindOptions(facets).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={formStyles.field}>
              <label htmlFor={`${id}-structure`} className={formStyles.label}>
                Broj soba
              </label>
              <select
                id={`${id}-structure`}
                className={select}
                value={draft.structure ?? ''}
                onChange={(e) => set('structure', (e.target.value || undefined) as Structure | undefined)}
              >
                <option value="">Sve strukture</option>
                {structureOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <fieldset className={styles.fieldset} disabled={scope === 'all'}>
            <legend className={formStyles.label}>Cijena ({unit})</legend>
            <div className={styles.range}>
              <label className="visually-hidden" htmlFor={`${id}-price-min`}>
                Cijena od
              </label>
              <input
                id={`${id}-price-min`}
                className={formStyles.control}
                inputMode="numeric"
                placeholder="Od"
                value={scope === 'all' ? '' : show(draft.priceMin)}
                onChange={(e) => set('priceMin', toNumber(e.target.value))}
              />
              <span aria-hidden="true">–</span>
              <label className="visually-hidden" htmlFor={`${id}-price-max`}>
                Cijena do
              </label>
              <input
                id={`${id}-price-max`}
                className={formStyles.control}
                inputMode="numeric"
                placeholder="Do"
                value={scope === 'all' ? '' : show(draft.priceMax)}
                onChange={(e) => set('priceMax', toNumber(e.target.value))}
              />
            </div>
            {scope === 'all' && (
              <p className={styles.note}>Izaberite Prodaja ili Izdavanje da biste filtrirali po cijeni.</p>
            )}
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={formStyles.label}>Površina (m²)</legend>
            <div className={styles.range}>
              <label className="visually-hidden" htmlFor={`${id}-area-min`}>
                Površina od
              </label>
              <input
                id={`${id}-area-min`}
                className={formStyles.control}
                inputMode="numeric"
                placeholder="Od"
                value={show(draft.areaMin)}
                onChange={(e) => set('areaMin', toNumber(e.target.value))}
              />
              <span aria-hidden="true">–</span>
              <label className="visually-hidden" htmlFor={`${id}-area-max`}>
                Površina do
              </label>
              <input
                id={`${id}-area-max`}
                className={formStyles.control}
                inputMode="numeric"
                placeholder="Do"
                value={show(draft.areaMax)}
                onChange={(e) => set('areaMax', toNumber(e.target.value))}
              />
            </div>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={formStyles.label}>Sprat (0 = prizemlje)</legend>
            <div className={styles.range}>
              <label className="visually-hidden" htmlFor={`${id}-floor-min`}>
                Sprat od
              </label>
              <input
                id={`${id}-floor-min`}
                className={formStyles.control}
                inputMode="numeric"
                placeholder="Od"
                value={show(draft.floorMin)}
                onChange={(e) => set('floorMin', toNumber(e.target.value, true))}
              />
              <span aria-hidden="true">–</span>
              <label className="visually-hidden" htmlFor={`${id}-floor-max`}>
                Sprat do
              </label>
              <input
                id={`${id}-floor-max`}
                className={formStyles.control}
                inputMode="numeric"
                placeholder="Do"
                value={show(draft.floorMax)}
                onChange={(e) => set('floorMax', toNumber(e.target.value, true))}
              />
            </div>
          </fieldset>

          <div className={styles.grid}>
            <div className={formStyles.field}>
              <label htmlFor={`${id}-furnishing`} className={formStyles.label}>
                Namještenost
              </label>
              <select
                id={`${id}-furnishing`}
                className={select}
                value={draft.furnishing ?? ''}
                onChange={(e) => set('furnishing', (e.target.value || undefined) as Furnishing | undefined)}
              >
                <option value="">Svejedno</option>
                {furnishingOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={formStyles.field}>
              <label htmlFor={`${id}-bathrooms`} className={formStyles.label}>
                Kupatila
              </label>
              <select
                id={`${id}-bathrooms`}
                className={select}
                value={draft.bathroomsMin ?? ''}
                onChange={(e) => set('bathroomsMin', e.target.value ? Number(e.target.value) : undefined)}
              >
                <option value="">Svejedno</option>
                {bathroomOptions(facets).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <fieldset className={styles.fieldset}>
            <legend className={formStyles.label}>Pogodnosti</legend>
            <div className={styles.checks}>
              {amenityOptions.map((o) => (
                <label key={o.value} className={formStyles.checkbox}>
                  <input type="checkbox" checked={draft.amenities.includes(o.value)} onChange={() => toggleAmenity(o.value)} />
                  {o.label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        <footer className={styles.footer}>
          <button type="button" className={buttonClass({ variant: 'secondary' })} onClick={() => setDraft({ amenities: [] })}>
            Poništi sve
          </button>
          <button type="submit" className={buttonClass({ className: styles.apply })}>
            Prikaži {count} {plural(count, ['rezultat', 'rezultata', 'rezultata'])}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
