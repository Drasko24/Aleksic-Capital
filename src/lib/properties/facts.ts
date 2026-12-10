import { messages } from '@/i18n';
import type { IconName } from '@/components/ui/Icon';
import { formatArea, formatDate, formatNumber, plural } from '../format';
import type { Property } from './types';

export interface Fact {
  label: string;
  value: string;
  icon?: IconName;
}

const m = messages.property;

function floorLabel(p: Property): string | null {
  if (p.floor === undefined) return null;
  const level = p.floor === 0 ? m.groundFloor : `${p.floor}.`;
  return p.totalFloors ? `${level} od ${p.totalFloors}` : level;
}

/**
 * The primary specification strip: area, structure, floor, furnishing, plus bedrooms and
 * bathrooms when known. Unknown facts are omitted. These values are NOT repeated in
 * `detailedFactGroups`.
 */
export function keyFacts(p: Property): Fact[] {
  const facts: (Fact | null)[] = [
    { label: m.area, value: formatArea(p.area), icon: 'area' },
    { label: m.structure, value: messages.structure[p.structure], icon: 'rooms' },
    floorLabel(p) ? { label: m.floor, value: floorLabel(p)!, icon: 'layers' } : null,
    p.furnishing ? { label: m.furnishing, value: messages.furnishing[p.furnishing], icon: 'sofa' } : null,
    p.bedrooms !== undefined ? { label: m.bedrooms, value: String(p.bedrooms), icon: 'bed' } : null,
    p.bathrooms !== undefined ? { label: m.bathrooms, value: String(p.bathrooms), icon: 'bath' } : null,
  ];
  return facts.filter((f): f is Fact => f !== null);
}

export interface FactGroup {
  title: string;
  facts: Fact[];
}

/**
 * Additional characteristics for "Detaljne karakteristike": only what the primary strip does not
 * already show, and only what the listing data actually contains.
 */
export function detailedFactGroups(p: Property): FactGroup[] {
  const groups: { title: string; facts: (Fact | null)[] }[] = [
    {
      title: 'Osnovni podaci',
      facts: [
        { label: 'Vrsta nekretnine', value: messages.kind[p.kind] },
        p.reference ? { label: m.reference, value: p.reference } : null,
        p.yearBuilt ? { label: m.yearBuilt, value: String(p.yearBuilt) } : null,
        p.energyClass ? { label: m.energyClass, value: p.energyClass } : null,
      ],
    },
    {
      title: 'Prostor i instalacije',
      facts: [
        p.terraceArea ? { label: m.terrace, value: formatArea(p.terraceArea) } : null,
        p.orientation ? { label: m.orientation, value: p.orientation } : null,
        p.joinery ? { label: m.joinery, value: p.joinery } : null,
        p.heating ? { label: m.heating, value: p.heating } : null,
        p.parkingSpaces
          ? { label: m.parking, value: `${p.parkingSpaces} ${plural(p.parkingSpaces, ['mjesto', 'mjesta', 'mjesta'])}` }
          : null,
      ],
    },
    {
      title: 'Uslovi zakupa',
      facts: [
        p.deposit ? { label: m.deposit, value: `${formatNumber(p.deposit)} €` } : null,
        p.availableFrom ? { label: m.availableFrom, value: formatDate(p.availableFrom) } : null,
        p.minimumLeaseMonths
          ? {
              label: m.minimumLease,
              value: `${p.minimumLeaseMonths} ${plural(p.minimumLeaseMonths, ['mjesec', 'mjeseca', 'mjeseci'])}`,
            }
          : null,
      ],
    },
  ];
  return groups
    .map((g) => ({ title: g.title, facts: g.facts.filter((f): f is Fact => f !== null) }))
    .filter((g) => g.facts.length > 0);
}
