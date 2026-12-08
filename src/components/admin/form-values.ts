import type { PropertyRow } from '@/data/property-mapper';

/** Početne vrijednosti forme (sve kao string; prazno = nije uneseno). Cijene su u eurima, u bazi u centima. */
export interface FormValues {
  [key: string]: string | string[] | boolean;
  amenities: string[];
  priceNegotiable: boolean;
}

const s = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : String(v));
const euros = (cents: number | null) => (cents === null ? '' : String(cents / 100));

export const emptyValues: FormValues = {
  title: '', summary: '', description: '', slug: '', reference: '', transaction: '', kind: '', structure: '', city: '', district: '',
  locationNote: '', distanceToCenterM: '', price: '', priceNegotiable: false, deposit: '', area: '', terraceArea: '', bedrooms: '',
  bathrooms: '', floor: '', totalFloors: '', yearBuilt: '', furnishing: '', heating: '', orientation: '', joinery: '', energyClass: '',
  parkingSpaces: '', availableFrom: '', minimumLeaseMonths: '', amenities: [], agentSlug: '',
};

export function valuesFromRow(r: PropertyRow): FormValues {
  return {
    title: r.title, summary: r.summary, description: r.description.join('\n\n'), slug: r.slug, reference: s(r.reference),
    transaction: r.transaction, kind: r.kind, structure: r.structure, city: r.city, district: s(r.district), locationNote: s(r.locationNote),
    distanceToCenterM: s(r.distanceToCenterM), price: euros(r.priceCents), priceNegotiable: r.priceNegotiable, deposit: euros(r.depositCents),
    area: s(r.area), terraceArea: s(r.terraceArea), bedrooms: s(r.bedrooms), bathrooms: s(r.bathrooms), floor: s(r.floor),
    totalFloors: s(r.totalFloors), yearBuilt: s(r.yearBuilt), furnishing: s(r.furnishing), heating: s(r.heating), orientation: s(r.orientation),
    joinery: s(r.joinery), energyClass: s(r.energyClass), parkingSpaces: s(r.parkingSpaces), availableFrom: s(r.availableFrom),
    minimumLeaseMonths: s(r.minimumLeaseMonths), amenities: [...r.amenities], agentSlug: s(r.agentSlug),
  };
}
