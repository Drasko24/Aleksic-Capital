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

/** Full characteristics list for the details section. */
export function detailedFacts(p: Property): Fact[] {
  const facts: (Fact | null)[] = [
    { label: 'Vrsta nekretnine', value: messages.kind[p.kind] },
    { label: m.structure, value: messages.structure[p.structure] },
    { label: m.area, value: formatArea(p.area) },
    p.terraceArea ? { label: m.terrace, value: formatArea(p.terraceArea) } : null,
    floorLabel(p) ? { label: m.floor, value: floorLabel(p)! } : null,
    p.yearBuilt ? { label: m.yearBuilt, value: String(p.yearBuilt) } : null,
    p.furnishing ? { label: m.furnishing, value: messages.furnishing[p.furnishing] } : null,
    p.heating ? { label: m.heating, value: p.heating } : null,
    p.parkingSpaces
      ? { label: m.parking, value: `${p.parkingSpaces} ${plural(p.parkingSpaces, ['mjesto', 'mjesta', 'mjesta'])}` }
      : null,
    p.deposit ? { label: m.deposit, value: `${formatNumber(p.deposit)} €` } : null,
    p.availableFrom ? { label: m.availableFrom, value: formatDate(p.availableFrom) } : null,
    p.minimumLeaseMonths
      ? {
          label: m.minimumLease,
          value: `${p.minimumLeaseMonths} ${plural(p.minimumLeaseMonths, ['mjesec', 'mjeseca', 'mjeseci'])}`,
        }
      : null,
    p.reference ? { label: m.reference, value: p.reference } : null,
  ];
  return facts.filter((f): f is Fact => f !== null);
}
