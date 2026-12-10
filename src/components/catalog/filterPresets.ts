import { formatNumber } from '@/lib/format';
import type { PropertyFilters } from '@/lib/properties/filters';
import type { TransactionType } from '@/lib/properties/types';

/** Quick ranges for price and area. `min`/`max` map directly to the URL filters. */
export interface RangePreset {
  label: string;
  min?: number;
  max?: number;
}

/** Builds "Do A €", "A–B €", …, "Z+ €" from ascending boundaries. */
function presetsFrom(bounds: number[], unit: string): RangePreset[] {
  const n = formatNumber;
  const list: RangePreset[] = [{ label: `Do ${n(bounds[0]!)} ${unit}`, max: bounds[0] }];
  for (let i = 1; i < bounds.length; i++) {
    list.push({ label: `${n(bounds[i - 1]!)}–${n(bounds[i]!)} ${unit}`, min: bounds[i - 1], max: bounds[i] });
  }
  const last = bounds[bounds.length - 1]!;
  list.push({ label: `${n(last)}+ ${unit}`, min: last });
  return list;
}

export const PRICE_PRESETS: Record<TransactionType, RangePreset[]> = {
  rent: presetsFrom([350, 500, 800], '€'),
  sale: presetsFrom([80000, 120000, 180000], '€'),
};

export const AREA_PRESETS: RangePreset[] = presetsFrom([45, 70, 100], 'm²');

export const presetMatches = (preset: RangePreset, min: number | undefined, max: number | undefined) =>
  preset.min === min && preset.max === max;

export const findPreset = (presets: RangePreset[], min: number | undefined, max: number | undefined) =>
  presets.find((p) => presetMatches(p, min, max));

/* Floor ---------------------------------------------------------------------- */

export type FloorChoice = 'ground' | 'low' | 'high' | 'penthouse';

export interface FloorOption {
  id: FloorChoice;
  label: string;
  changes: Pick<PropertyFilters, 'floorMin' | 'floorMax' | 'kind'>;
}

/** Penthouse is a property kind in the data; it is never inferred from the floor number. */
export const FLOOR_OPTIONS: FloorOption[] = [
  { id: 'ground', label: 'Prizemlje', changes: { floorMin: 0, floorMax: 0, kind: undefined } },
  { id: 'low', label: '1–3. sprat', changes: { floorMin: 1, floorMax: 3, kind: undefined } },
  { id: 'high', label: 'Viši spratovi', changes: { floorMin: 4, floorMax: undefined, kind: undefined } },
  { id: 'penthouse', label: 'Penthouse', changes: { floorMin: undefined, floorMax: undefined, kind: 'penthouse' } },
];

export const NO_FLOOR: Pick<PropertyFilters, 'floorMin' | 'floorMax'> = { floorMin: undefined, floorMax: undefined };

export function activeFloor(f: Pick<PropertyFilters, 'floorMin' | 'floorMax' | 'kind'>): FloorChoice | undefined {
  if (f.kind === 'penthouse') return 'penthouse';
  return FLOOR_OPTIONS.find(
    (o) => o.id !== 'penthouse' && o.changes.floorMin === f.floorMin && o.changes.floorMax === f.floorMax,
  )?.id;
}
