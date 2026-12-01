import { describe, expect, it } from 'vitest';
import { demoProperties } from '@/data/fixtures/properties';
import { countActiveFilters, matchesFilters, parseFilters, serializeFilters, sortProperties } from './filters';

const cities = ['podgorica', 'budva', 'tivat', 'bar'];

describe('parseFilters / serializeFilters', () => {
  it('round-trips a full filter set through URL params', () => {
    const params = new URLSearchParams(
      'grad=budva&struktura=dvosoban&cijenaOd=100000&cijenaDo=300000&povrsinaOd=50&namjestenost=namjesten&pogodnosti=terasa,lift&sortiranje=cijena-rastuce&strana=2',
    );
    const filters = parseFilters(params, cities);
    expect(filters).toMatchObject({
      city: 'budva',
      structure: 'two-bedroom',
      priceMin: 100000,
      priceMax: 300000,
      areaMin: 50,
      furnishing: 'furnished',
      amenities: ['terrace', 'elevator'],
      sort: 'price-asc',
      page: 2,
    });
    expect(parseFilters(serializeFilters(filters), cities)).toEqual(filters);
  });

  it('ignores unknown or malicious values', () => {
    const filters = parseFilters({ grad: 'paris', struktura: '<script>', cijenaDo: '-5', sortiranje: 'x', strana: 'abc' }, cities);
    expect(filters).toEqual({ amenities: [], sort: 'newest', page: 1, city: undefined, structure: undefined, priceMin: undefined, priceMax: undefined, areaMin: undefined, areaMax: undefined, furnishing: undefined });
  });

  it('swaps inverted ranges', () => {
    const filters = parseFilters({ cijenaOd: '500', cijenaDo: '100' }, cities);
    expect([filters.priceMin, filters.priceMax]).toEqual([100, 500]);
  });

  it('omits defaults from the URL', () => {
    expect(serializeFilters({ sort: 'newest', page: 1, amenities: [] }).toString()).toBe('');
  });

  it('counts active filters, excluding sort and page', () => {
    expect(countActiveFilters(parseFilters({ grad: 'bar', cijenaOd: '1', cijenaDo: '2', pogodnosti: 'lift,parking', sortiranje: 'povrsina' }, cities))).toBe(4);
  });
});

describe('matchesFilters', () => {
  const base = parseFilters({}, cities);
  const sale = demoProperties.filter((p) => p.transaction === 'sale');

  it('filters by city and structure', () => {
    const result = sale.filter((p) => matchesFilters(p, { ...base, city: 'podgorica', structure: 'one-bedroom' }));
    expect(result.map((p) => p.id)).toEqual(['demo-06']);
  });

  it('treats balcony as satisfying the terrace filter', () => {
    const p = demoProperties.find((x) => x.id === 'demo-01')!;
    expect(p.amenities).toContain('balcony');
    expect(matchesFilters(p, { ...base, amenities: ['terrace'] })).toBe(true);
  });

  it('excludes price-on-request listings from price ranges', () => {
    const p = { ...demoProperties[0]!, price: null };
    expect(matchesFilters(p, base)).toBe(true);
    expect(matchesFilters(p, { ...base, priceMax: 999999 })).toBe(false);
  });
});

describe('sortProperties', () => {
  it('sorts by price ascending and descending', () => {
    const sale = demoProperties.filter((p) => p.transaction === 'sale');
    const asc = sortProperties(sale, 'price-asc').map((p) => p.price!.amount);
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
    const desc = sortProperties(sale, 'price-desc').map((p) => p.price!.amount);
    expect(desc).toEqual([...desc].sort((a, b) => b - a));
  });
});
