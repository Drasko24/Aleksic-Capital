import { messages } from '@/i18n';
import { formatArea, formatDate, formatNumber, plural } from '../format';
import type { Property } from './types';

export interface Fact {
  label: string;
  value: string;
}

const m = messages.property;

function floorLabel(p: Property): string | null {
  if (p.floor === undefined) return null;
  const level = p.floor === 0 ? m.groundFloor : `${p.floor}.`;
  return p.totalFloors ? `${level} od ${p.totalFloors}` : level;
}

/** Up to six essential characteristics for the compact key-facts grid. Unknown facts are omitted. */
export function keyFacts(p: Property): Fact[] {
  const facts: (Fact | null)[] = [
    { label: m.area, value: formatArea(p.area) },
    { label: m.structure, value: messages.structure[p.structure] },
    p.bedrooms !== undefined ? { label: m.bedrooms, value: String(p.bedrooms) } : null,
    p.bathrooms !== undefined ? { label: m.bathrooms, value: String(p.bathrooms) } : null,
    floorLabel(p) ? { label: m.floor, value: floorLabel(p)! } : null,
    p.transaction === 'rent' && p.furnishing
      ? { label: m.furnishing, value: messages.furnishing[p.furnishing] }
      : p.yearBuilt
        ? { label: m.yearBuilt, value: String(p.yearBuilt) }
        : null,
  ];
  return facts.filter((f): f is Fact => f !== null).slice(0, 6);
}

export interface FactGroup {
  title: string;
  facts: Fact[];
}

/**
 * Detailed characteristics grouped for the "Detaljne karakteristike" section.
 * Only known facts are listed; empty groups are dropped.
 */
export function detailedFactGroups(p: Property): FactGroup[] {
  const groups: { title: string; facts: (Fact | null)[] }[] = [
    {
      title: 'Osnovni podaci',
      facts: [
        { label: 'Vrsta nekretnine', value: messages.kind[p.kind] },
        { label: 'Ponuda', value: messages.transaction[p.transaction] },
        p.reference ? { label: m.reference, value: p.reference } : null,
        p.yearBuilt ? { label: m.yearBuilt, value: String(p.yearBuilt) } : null,
      ],
    },
    {
      title: 'Prostor',
      facts: [
        { label: m.area, value: formatArea(p.area) },
        p.terraceArea ? { label: m.terrace, value: formatArea(p.terraceArea) } : null,
        { label: m.structure, value: messages.structure[p.structure] },
        p.bedrooms !== undefined ? { label: m.bedrooms, value: String(p.bedrooms) } : null,
        p.bathrooms !== undefined ? { label: m.bathrooms, value: String(p.bathrooms) } : null,
        floorLabel(p) ? { label: m.floor, value: floorLabel(p)! } : null,
      ],
    },
    {
      title: 'Opremljenost i instalacije',
      facts: [
        p.furnishing ? { label: m.furnishing, value: messages.furnishing[p.furnishing] } : null,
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
