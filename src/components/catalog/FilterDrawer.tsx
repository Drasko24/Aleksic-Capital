'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { messages } from '@/i18n';
import { plural } from '@/lib/format';
import {
  PROPERTY_TYPE_SLUGS,
  typeSupports,
  dropInapplicable,
  type AmenityFilter,
  type PropertyFilters,
} from '@/lib/properties/filters';
import type { Furnishing, PropertyType, Structure } from '@/lib/properties/types';
import { buttonClass } from '../ui/button';
import { Icon, type IconName } from '../ui/Icon';
import { useCatalog } from './CatalogProvider';
import {
  AREA_PRESETS,
  FLOOR_OPTIONS,
  NO_FLOOR,
  PRICE_PRESETS,
  activeFloor,
  findPreset,
  presetMatches,
  type RangePreset,
} from './filterPresets';
import {
  amenityOptions,
  bathroomOptions,
  cityOptions,
  districtOptions,
  furnishingOptions,
  priceUnit,
} from './filterOptions';
import styles from './FilterDrawer.module.css';

type Draft = Omit<PropertyFilters, 'sort' | 'page'>;

const toNumber = (value: string) => {
  const digits = value.replace(/\D/g, '');
  const n = digits ? Number(digits) : 0;
  return n > 0 ? n : undefined;
};

const show = (n: number | undefined) => (n === undefined ? '' : String(n));

const TYPES = Object.keys(PROPERTY_TYPE_SLUGS) as PropertyType[];

/** Short structure labels for the segmented control: 1.0, 2.0 … (full names go to screen readers). */
const STRUCTURE_SEGMENTS: { value: Structure; label: string; full: string }[] = [
  { value: 'studio', label: 'Garsonjera', full: messages.structure.studio },
  { value: 'one-bedroom', label: '1.0', full: messages.structure['one-bedroom'] },
  { value: 'two-bedroom', label: '2.0', full: messages.structure['two-bedroom'] },
  { value: 'three-bedroom', label: '3.0', full: messages.structure['three-bedroom'] },
  { value: 'four-plus', label: '4+', full: messages.structure['four-plus'] },
];

const AMENITY_ICONS: Record<AmenityFilter, IconName> = {
  terrace: 'terrace',
  'sea-view': 'waves',
  elevator: 'elevator',
  parking: 'parking',
  'new-build': 'building',
};

const FURNISHING_LABELS: Record<Furnishing, string> = {
  furnished: 'Namješten',
  'semi-furnished': 'Polunamješten',
  unfurnished: 'Prazan',
};

const CLOSE_MS = 240;

/** One selectable chip (aria-pressed toggle). */
function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className={styles.chip} aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  );
}

/** Divided frame: [ Od € | Do € ]. Always visible on desktop; on mobile only for custom ranges. */
function RangeFrame({
  id,
  label,
  unit,
  min,
  max,
  onChange,
  disabled,
  collapsed,
}: {
  id: string;
  label: string;
  unit: string;
  min: number | undefined;
  max: number | undefined;
  onChange: (min: number | undefined, max: number | undefined) => void;
  disabled?: boolean;
  collapsed?: boolean;
}) {
  return (
    <div className={styles.frame} data-collapsed={collapsed || undefined} data-disabled={disabled || undefined}>
      <label className={styles.frameCell}>
        <span className="visually-hidden">{label} od</span>
        <input
          id={`${id}-min`}
          className={styles.frameInput}
          inputMode="numeric"
          autoComplete="off"
          placeholder="Od"
          disabled={disabled}
          value={show(min)}
          onChange={(e) => onChange(toNumber(e.target.value), max)}
        />
        <span className={styles.frameUnit} aria-hidden="true">
          {unit}
        </span>
      </label>
      <label className={styles.frameCell}>
        <span className="visually-hidden">{label} do</span>
        <input
          id={`${id}-max`}
          className={styles.frameInput}
          inputMode="numeric"
          autoComplete="off"
          placeholder="Do"
          disabled={disabled}
          value={show(max)}
          onChange={(e) => onChange(min, toNumber(e.target.value))}
        />
        <span className={styles.frameUnit} aria-hidden="true">
          {unit}
        </span>
      </label>
    </div>
  );
}

/** Mobile presets plus a discreet custom-range switch; desktop shows only the frame. */
function RangeControl({
  id,
  label,
  unit,
  presets,
  min,
  max,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  unit: string;
  presets: RangePreset[];
  min: number | undefined;
  max: number | undefined;
  onChange: (min: number | undefined, max: number | undefined) => void;
  disabled?: boolean;
}) {
  const hasValue = min !== undefined || max !== undefined;
  const customValue = hasValue && !findPreset(presets, min, max);
  const [customOpen, setCustomOpen] = useState(false);
  const showFrame = customOpen || customValue;

  return (
    <div className={styles.range}>
      <div className={styles.presets} role="group" aria-label={label}>
        {presets.map((p) => {
          const active = presetMatches(p, min, max);
          return (
            <Chip key={p.label} active={active} onClick={() => (disabled ? undefined : active ? onChange(undefined, undefined) : onChange(p.min, p.max))}>
              {p.label}
            </Chip>
          );
        })}
        <button type="button" className={styles.textLink} aria-expanded={showFrame} onClick={() => setCustomOpen((v) => !v)} disabled={disabled}>
          Prilagođeni raspon
        </button>
      </div>
      <RangeFrame
        id={id}
        label={label}
        unit={unit}
        min={min}
        max={max}
        onChange={onChange}
        disabled={disabled}
        collapsed={!showFrame}
      />
    </div>
  );
}

/**
 * Filter panel: right-hand slide-over on desktop (420px), full-width bottom sheet below 1024px.
 * Changes are collected in a draft and only applied by the primary action; closing discards them.
 * The primary action shows the live number of matching listings.
 */
export function FilterDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { scope, filters, facets, update, countMatches } = useCatalog();
  const [draft, setDraft] = useState<Draft>(filters);
  const [closing, setClosing] = useState(false);

  // Start each session from the applied filters.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(filters);
      setClosing(false);
    }
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Lock page scroll while open (the scroll position itself is untouched, so it is kept on close).
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const previous = { overflow: root.style.overflow, paddingRight: root.style.paddingRight };
    const scrollbar = window.innerWidth - root.clientWidth;
    root.style.overflow = 'hidden';
    if (scrollbar > 0) root.style.paddingRight = `${scrollbar}px`;
    return () => {
      root.style.overflow = previous.overflow;
      root.style.paddingRight = previous.paddingRight;
    };
  }, [open]);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  /** Plays the exit animation, then closes. */
  const requestClose = () => {
    if (closing) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return onClose();
    setClosing(true);
    closeTimer.current = setTimeout(onClose, CLOSE_MS);
  };

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => dropInapplicable({ ...d, [key]: value }));
  const patch = (changes: Partial<Draft>) => setDraft((d) => dropInapplicable({ ...d, ...changes }));
  const toggleAmenity = (amenity: AmenityFilter) =>
    set('amenities', draft.amenities.includes(amenity) ? draft.amenities.filter((a) => a !== amenity) : [...draft.amenities, amenity]);
  const toggleStructure = (value: Structure) =>
    set('structures', draft.structures.includes(value) ? draft.structures.filter((s) => s !== value) : [...draft.structures, value]);

  const count = countMatches({ ...draft, sort: filters.sort, page: 1 });
  const districts = districtOptions(facets, draft.city);
  const type = draft.propertyType;
  const priceLocked = scope === 'all';
  const unit = priceUnit(scope);
  const floor = activeFloor(draft);
  const bathrooms = bathroomOptions(facets);
  const hasFloorValue = draft.floorMin !== undefined || draft.floorMax !== undefined;
  const selectClass = styles.select;

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      data-closing={closing || undefined}
      aria-labelledby={`${id}-title`}
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <form
        className={styles.panel}
        onSubmit={(e) => {
          e.preventDefault();
          update({ ...draft });
          requestClose();
        }}
      >
        <header className={styles.header}>
          <h2 id={`${id}-title`} className={styles.title}>
            Svi filteri
          </h2>
          <button type="button" className={styles.close} onClick={requestClose} autoFocus>
            <Icon name="close" size={22} />
            <span className="visually-hidden">Zatvori filtere</span>
          </button>
        </header>

        <div className={styles.body}>
          {/* 1. Lokacija ------------------------------------------------------ */}
          <section className={styles.section} aria-labelledby={`${id}-s1`}>
            <h3 id={`${id}-s1`} className={styles.sectionTitle}>
              Lokacija
            </h3>
            <div className={styles.twoCol}>
              <div className={styles.field}>
                <label htmlFor={`${id}-city`} className={styles.label}>
                  Grad
                </label>
                <select
                  id={`${id}-city`}
                  className={selectClass}
                  value={draft.city ?? ''}
                  onChange={(e) => patch({ city: e.target.value || undefined, district: undefined })}
                >
                  {facets.cities.length !== 1 && <option value="">Svi gradovi</option>}
                  {cityOptions(facets).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.field}>
                <label htmlFor={`${id}-district`} className={styles.label}>
                  Naselje
                </label>
                <select
                  id={`${id}-district`}
                  className={selectClass}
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
            </div>
            <div className={styles.field}>
              <span id={`${id}-type`} className={styles.label}>
                Tip nekretnine
              </span>
              <div className={styles.chips} role="group" aria-labelledby={`${id}-type`}>
                <Chip active={!type} onClick={() => set('propertyType', undefined)}>
                  Svi
                </Chip>
                {TYPES.map((t) => (
                  <Chip key={t} active={type === t} onClick={() => set('propertyType', type === t ? undefined : t)}>
                    {messages.propertyType[t]}
                  </Chip>
                ))}
              </div>
            </div>
          </section>

          {/* 2. Struktura i površina ------------------------------------------ */}
          <section className={styles.section} aria-labelledby={`${id}-s2`}>
            <h3 id={`${id}-s2`} className={styles.sectionTitle}>
              Struktura i površina
            </h3>
            {typeSupports(type, 'structure') && (
              <div className={styles.field}>
                <span id={`${id}-structure`} className={styles.label}>
                  Struktura
                </span>
                <div className={styles.segmented} role="group" aria-labelledby={`${id}-structure`}>
                  <button
                    type="button"
                    className={styles.segment}
                    aria-pressed={draft.structures.length === 0}
                    onClick={() => set('structures', [])}
                  >
                    Sve
                  </button>
                  {STRUCTURE_SEGMENTS.map((s) => (
                    <button
                      key={s.value}
                      type="button"
                      className={styles.segment}
                      aria-pressed={draft.structures.includes(s.value)}
                      onClick={() => toggleStructure(s.value)}
                    >
                      <span aria-hidden="true">{s.label}</span>
                      <span className="visually-hidden">{s.full}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className={styles.field}>
              <span id={`${id}-area`} className={styles.label}>
                Površina (m²)
              </span>
              <RangeControl
                id={`${id}-area-range`}
                label="Površina"
                unit="m²"
                presets={AREA_PRESETS}
                min={draft.areaMin}
                max={draft.areaMax}
                onChange={(areaMin, areaMax) => patch({ areaMin, areaMax })}
              />
            </div>
            {typeSupports(type, 'floor') && (
              <div className={styles.field}>
                <span id={`${id}-floor`} className={styles.label}>
                  Sprat
                </span>
                <div className={styles.chips} role="group" aria-labelledby={`${id}-floor`}>
                  <Chip
                    active={!floor && !hasFloorValue}
                    onClick={() => patch({ ...NO_FLOOR, kind: draft.kind === 'penthouse' ? undefined : draft.kind })}
                  >
                    Svejedno
                  </Chip>
                  {FLOOR_OPTIONS.map((o) => (
                    <Chip
                      key={o.id}
                      active={floor === o.id}
                      onClick={() => patch(floor === o.id ? { ...NO_FLOOR, kind: undefined } : o.changes)}
                    >
                      {o.label}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
            {typeSupports(type, 'bathrooms') && bathrooms.length > 0 && (
              <div className={styles.field}>
                <span id={`${id}-bathrooms`} className={styles.label}>
                  Kupatila
                </span>
                <div className={styles.chips} role="group" aria-labelledby={`${id}-bathrooms`}>
                  <Chip active={!draft.bathroomsMin} onClick={() => set('bathroomsMin', undefined)}>
                    Svejedno
                  </Chip>
                  {bathrooms.map((o) => (
                    <Chip key={o.value} active={draft.bathroomsMin === o.value} onClick={() => set('bathroomsMin', draft.bathroomsMin === o.value ? undefined : o.value)}>
                      {o.label}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* 3. Budžet --------------------------------------------------------- */}
          <section className={styles.section} aria-labelledby={`${id}-s3`}>
            <h3 id={`${id}-s3`} className={styles.sectionTitle}>
              Budžet
            </h3>
            <div className={styles.field}>
              <span className={styles.label}>{scope === 'rent' ? 'Mjesečna cijena (€)' : `Cijena (${unit})`}</span>
              <RangeControl
                id={`${id}-price-range`}
                label="Cijena"
                unit="€"
                presets={PRICE_PRESETS[scope === 'sale' ? 'sale' : 'rent']}
                min={priceLocked ? undefined : draft.priceMin}
                max={priceLocked ? undefined : draft.priceMax}
                onChange={(priceMin, priceMax) => patch({ priceMin, priceMax })}
                disabled={priceLocked}
              />
              {priceLocked && (
                <p className={styles.note}>
                  Izaberite Prodaja ili Izdavanje da biste filtrirali po cijeni; kupovne i mjesečne cijene se ne porede.
                </p>
              )}
            </div>
          </section>

          {/* 4. Dodatne pogodnosti ---------------------------------------------- */}
          {(typeSupports(type, 'furnishing') || typeSupports(type, 'amenities')) && (
            <section className={styles.section} aria-labelledby={`${id}-s4`}>
              <h3 id={`${id}-s4`} className={styles.sectionTitle}>
                Dodatne pogodnosti
              </h3>
              {typeSupports(type, 'furnishing') && (
                <div className={styles.field}>
                  <span id={`${id}-furnishing`} className={styles.label}>
                    Namještenost
                  </span>
                  <div className={styles.chips} role="group" aria-labelledby={`${id}-furnishing`}>
                    <Chip active={!draft.furnishing} onClick={() => set('furnishing', undefined)}>
                      Svejedno
                    </Chip>
                    {furnishingOptions.map((o) => (
                      <Chip key={o.value} active={draft.furnishing === o.value} onClick={() => set('furnishing', draft.furnishing === o.value ? undefined : o.value)}>
                        {FURNISHING_LABELS[o.value]}
                      </Chip>
                    ))}
                  </div>
                </div>
              )}
              {typeSupports(type, 'amenities') && (
                <div className={styles.field}>
                  <span id={`${id}-amenities`} className={styles.label}>
                    Pogodnosti
                  </span>
                  <div className={styles.cards} role="group" aria-labelledby={`${id}-amenities`}>
                    {amenityOptions.map((o) => (
                      <button
                        key={o.value}
                        type="button"
                        className={styles.card}
                        aria-pressed={draft.amenities.includes(o.value)}
                        onClick={() => toggleAmenity(o.value)}
                      >
                        <Icon name={AMENITY_ICONS[o.value]} size={22} />
                        <span>{o.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.reset}
            onClick={() => setDraft({ amenities: [], structures: [] })}
          >
            Poništi sve
          </button>
          <button type="submit" className={buttonClass({ className: styles.apply })}>
            <span>
              Prikaži <span className="tabular">{count}</span> {plural(count, ['nekretninu', 'nekretnine', 'nekretnina'])}
            </span>
            <Icon name="arrow-right" size={18} />
          </button>
        </footer>
      </form>
    </dialog>
  );
}
