/**
 * TEMPLATE for the first real listing — copy to e.g. ./ac-001-<slug>.ts,
 * fill in the verified facts, and add it to the array in ./index.ts.
 * Omit any field that is not known; the UI hides missing values.
 * This file is not imported anywhere.
 */
import type { Property } from '@/lib/properties/types';
import { clientImage } from '../images';

export const exampleListing: Property = {
  id: 'ac-001',
  slug: 'dvosoban-stan-primjer-podgorica', // lowercase, hyphenated, no "demo-" prefix
  reference: 'AC-001', // agency reference, if the client uses one
  isDemo: false,
  status: 'available',
  transaction: 'sale', // or 'rent' (then price.period = 'month')
  kind: 'apartment',
  structure: 'two-bedroom',
  title: 'Dvosoban stan …',
  summary: 'Jedna rečenica za pretragu i dijeljenje.',
  description: ['Prvi pasus opisa.', 'Drugi pasus opisa.'],
  price: { amount: 0, currency: 'EUR' }, // null → "Cijena na upit"
  location: { city: 'podgorica', district: 'Naselje' },
  area: 0,
  // terraceArea, bedrooms, bathrooms, floor, totalFloors, yearBuilt, furnishing,
  // heating, parkingSpaces, deposit, availableFrom, minimumLeaseMonths — only if verified
  amenities: [],
  images: [
    clientImage('properties/ac-001/01.webp', 'Dnevni boravak sa izlazom na terasu'),
    // first image is the card cover; keep 4:3-friendly composition
  ],
  featured: true,
  publishedAt: '2026-12-01',
};
