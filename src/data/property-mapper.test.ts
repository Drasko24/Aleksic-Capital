import { describe, expect, it } from 'vitest';
import { centsToEuro, euroToCents, imageRowToImage, rowToProperty, type ImageRow, type PropertyRow } from './property-mapper';

const base: PropertyRow = {
  id: 'x1', slug: 'x-1', reference: null, isDemo: false, publication: 'published', availability: 'available',
  featured: false, publishedAt: new Date('2026-11-26T00:00:00Z'), slugLocked: true, transaction: 'sale', kind: 'apartment',
  structure: 'studio', title: 't', summary: 's', description: ['a'], priceCents: 17_200_000, priceNegotiable: false,
  depositCents: null, city: 'podgorica', district: null, locationNote: null, distanceToCenterM: null, nearby: [],
  area: 30, terraceArea: null, bedrooms: null, bathrooms: null, floor: null, totalFloors: null, yearBuilt: null,
  furnishing: null, heating: null, orientation: null, joinery: null, energyClass: null, parkingSpaces: null,
  availableFrom: null, minimumLeaseMonths: null, amenities: [], agentSlug: null,
  createdAt: new Date(), updatedAt: new Date(),
};

describe('cijene', () => {
  it('cente pretvara u cijele eure i odbija ne-cijele iznose', () => {
    expect(centsToEuro(17_200_000)).toBe(172_000);
    expect(() => centsToEuro(17_200_050)).toThrow();
    expect(euroToCents(480)).toBe(48_000);
    expect(() => euroToCents(480.5)).toThrow();
    expect(() => euroToCents(-1)).toThrow();
    expect(euroToCents(30_000_000)).toBe(3_000_000_000); // iznad int4 opsega
  });
});

describe('rowToProperty', () => {
  it('izostavlja null polja (nema ključeva sa undefined), pa JSON round-trip ne mijenja ništa', () => {
    const p = rowToProperty(base, []);
    expect(JSON.parse(JSON.stringify(p))).toStrictEqual(p);
    expect(Object.keys(p)).not.toContain('district');
    expect(p.location).toStrictEqual({ city: 'podgorica' });
    expect(p.publishedAt).toBe('2026-11-26');
  });

  it('najam dobija period "month", cijena na upit je null', () => {
    expect(rowToProperty({ ...base, transaction: 'rent', priceCents: 48_000 }, []).price).toStrictEqual({
      amount: 480, currency: 'EUR', period: 'month',
    });
    expect(rowToProperty({ ...base, priceCents: null }, []).price).toBeNull();
  });

  it('sortira fotografije po poziciji i gradi /media src', () => {
    const img = (position: number, key: string): ImageRow => ({
      id: key, propertyId: 'x1', storageKey: `properties/x1/${key}`, width: 10, height: 5, alt: 'a', position,
      credit: null, illustrative: false, blurDataUrl: null, createdAt: new Date(),
    });
    const p = rowToProperty(base, [img(1, 'b'), img(0, 'a')]);
    expect(p.images.map((i) => i.src)).toEqual(['/media/properties/x1/a?mw=10', '/media/properties/x1/b?mw=10']);
    expect(imageRowToImage(img(0, 'a'))).not.toHaveProperty('credit');
    // blurDataURL se mapira samo kad postoji (null → ključ izostavljen).
    expect(imageRowToImage(img(0, 'a'))).not.toHaveProperty('blurDataURL');
    expect(imageRowToImage({ ...img(0, 'a'), blurDataUrl: 'data:image/webp;base64,AAA' }).blurDataURL).toBe('data:image/webp;base64,AAA');
  });

  it('odbija nevaljan nearby i neobjavljen red', () => {
    expect(() => rowToProperty({ ...base, nearby: [{ kind: 'x' }] }, [])).toThrow();
    expect(() => rowToProperty({ ...base, publishedAt: null }, [])).toThrow();
  });
});
