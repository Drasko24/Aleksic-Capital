'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { cities } from '@/data/locations';
import { messages } from '@/i18n';
import {
  AMENITY_FILTER_SLUGS,
  FURNISHING_SLUGS,
  STRUCTURE_SLUGS,
  type AmenityFilter,
  type PropertyFilters,
} from '@/lib/properties/filters';
import type { Furnishing, Structure, TransactionType } from '@/lib/properties/types';
import { buttonClass } from '../ui/button';
import { Icon } from '../ui/Icon';
import { useCatalog } from './CatalogProvider';
import styles from './FilterDrawer.module.css';
import formStyles from '../ui/form.module.css';

const amenityLabels: Record<AmenityFilter, string> = {
  terrace: 'Terasa ili balkon',
  'sea-view': messages.amenity['sea-view'],
  elevator: messages.amenity.elevator,
  parking: 'Parking ili garaža',
  'new-build': messages.amenity['new-build'],
};

interface FilterDrawerProps {
  open: boolean;
  transaction: TransactionType;
  onClose: () => void;
}

type Draft = Omit<PropertyFilters, 'sort' | 'page'>;

const toNumber = (value: string) => {
  const n = Number(value.replace(/\D/g, ''));
  return n > 0 ? n : undefined;
};

export function FilterDrawer({ open, transaction, onClose }: FilterDrawerProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { filters, update } = useCatalog();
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

  const priceUnit = transaction === 'rent' ? '€/mj.' : '€';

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
          <div className={styles.group}>
            <div className={formStyles.field}>
              <label htmlFor={`${id}-city`} className={formStyles.label}>
                Lokacija
              </label>
              <select
                id={`${id}-city`}
                className={`${formStyles.control} ${formStyles.select}`}
                value={draft.city ?? ''}
                onChange={(e) => set('city', e.target.value || undefined)}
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
                value={draft.structure ?? ''}
                onChange={(e) => set('structure', (e.target.value || undefined) as Structure | undefined)}
              >
                <option value="">Sve strukture</option>
                {(Object.keys(STRUCTURE_SLUGS) as Structure[]).map((s) => (
                  <option key={s} value={s}>
                    {messages.structure[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <fieldset className={styles.fieldset}>
            <legend className={formStyles.label}>Cijena ({priceUnit})</legend>
            <div className={styles.range}>
              <label className="visually-hidden" htmlFor={`${id}-price-min`}>
                Cijena od
              </label>
              <input
                id={`${id}-price-min`}
                className={formStyles.control}
                inputMode="numeric"
                placeholder="Od"
                value={draft.priceMin ?? ''}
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
                value={draft.priceMax ?? ''}
                onChange={(e) => set('priceMax', toNumber(e.target.value))}
              />
            </div>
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
                value={draft.areaMin ?? ''}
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
                value={draft.areaMax ?? ''}
                onChange={(e) => set('areaMax', toNumber(e.target.value))}
              />
            </div>
          </fieldset>

          <div className={formStyles.field}>
            <label htmlFor={`${id}-furnishing`} className={formStyles.label}>
              Namještenost
            </label>
            <select
              id={`${id}-furnishing`}
              className={`${formStyles.control} ${formStyles.select}`}
              value={draft.furnishing ?? ''}
              onChange={(e) => set('furnishing', (e.target.value || undefined) as Furnishing | undefined)}
            >
              <option value="">Svejedno</option>
              {(Object.keys(FURNISHING_SLUGS) as Furnishing[]).map((f) => (
                <option key={f} value={f}>
                  {messages.furnishing[f]}
                </option>
              ))}
            </select>
          </div>

          <fieldset className={styles.fieldset}>
            <legend className={formStyles.label}>Pogodnosti</legend>
            <div className={styles.checks}>
              {(Object.keys(AMENITY_FILTER_SLUGS) as AmenityFilter[]).map((a) => (
                <label key={a} className={formStyles.checkbox}>
                  <input type="checkbox" checked={draft.amenities.includes(a)} onChange={() => toggleAmenity(a)} />
                  {amenityLabels[a]}
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        <footer className={styles.footer}>
          <button
            type="button"
            className={buttonClass({ variant: 'secondary' })}
            onClick={() => setDraft({ amenities: [] })}
          >
            Poništi sve
          </button>
          <button type="submit" className={buttonClass({ className: styles.apply })}>
            Prikaži rezultate
          </button>
        </footer>
      </form>
    </dialog>
  );
}
