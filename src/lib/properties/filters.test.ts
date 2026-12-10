import { describe, expect, it } from 'vitest';
import { demoProperties } from '@/data/fixtures/properties';
import { catalogHref, countActiveFilters, filtersForScope, matchesFilters, parseFilters, serializeFilters, sortProperties } from './filters';

const cities = ['podgorica', 'budva', 'tivat', 'bar'];

describe('parseFilters / serializeFilters', () => {
  it('round-trips a full filter set through URL params', () => {
    const params = new URLSearchParams(
      'grad=budva&struktura=dvosoban&cijenaOd=100000&cijenaDo=300000&povrsinaOd=50&namjestenost=namjesten&pogodnosti=terasa,lift&sortiranje=cijena-rastuce&strana=2',
    );
    const filters = parseFilters(params, cities);
    expect(filters).toMatchObject({
      city: 'budva',
      structures: ['two-bedroom'],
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
    expect(filters).toEqual({ amenities: [], sort: 'newest', page: 1, city: undefined, structures: [], propertyType: undefined, priceMin: undefined, priceMax: undefined, areaMin: undefined, areaMax: undefined, furnishing: undefined });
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
    const result = sale.filter((p) => matchesFilters(p, { ...base, city: 'podgorica', structures: ['one-bedroom'] }));
    expect(result.map((p) => p.id)).toEqual(['demo-06']);
  });

  it('combines structures with OR and ignores them for land', () => {
    const multi = sale.filter((p) => matchesFilters(p, { ...base, structures: ['studio', 'one-bedroom'] }));
    expect(multi.length).toBeGreaterThan(sale.filter((p) => matchesFilters(p, { ...base, structures: ['studio'] })).length);
    expect(multi.every((p) => ['studio', 'one-bedroom'].includes(p.structure))).toBe(true);
    expect(sale.some((p) => matchesFilters(p, { ...base, propertyType: 'house' }))).toBe(false);
    expect(sale.filter((p) => matchesFilters(p, { ...base, propertyType: 'apartment' }))).toHaveLength(sale.length);
  });

  it('round-trips structures and property type', () => {
    const query = serializeFilters({ ...base, propertyType: 'apartment', structures: ['studio', 'four-plus'] }).toString();
    expect(parseFilters(new URLSearchParams(query), cities)).toMatchObject({ propertyType: 'apartment', structures: ['studio', 'four-plus'] });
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

describe('scope, neighbourhood, type, floor and bathroom filters', () => {
  const base = parseFilters({}, cities);

  it('round-trips the new params and drops a neighbourhood without a city', () => {
    const params = new URLSearchParams('grad=podgorica&naselje=Zabjelo&tip=penthouse&spratOd=0&spratDo=4&kupatila=2');
    const filters = parseFilters(params, cities);
    expect(filters).toMatchObject({ city: 'podgorica', district: 'Zabjelo', kind: 'penthouse', floorMin: 0, floorMax: 4, bathroomsMin: 2 });
    expect(parseFilters(serializeFilters(filters), cities)).toEqual(filters);
    expect(parseFilters({ naselje: 'Zabjelo' }, cities).district).toBeUndefined();
    expect(parseFilters({ grad: 'bar', naselje: '<script>' }, cities).district).toBeUndefined();
  });

  it('filters by neighbourhood, type, floor and bathrooms', () => {
    const ids = (f: Partial<typeof base>) => demoProperties.filter((p) => matchesFilters(p, { ...base, ...f })).map((p) => p.id);
    expect(ids({ city: 'podgorica', district: 'Zabjelo' })).toEqual(['demo-01']);
    expect(ids({ kind: 'penthouse' }).length).toBe(1);
    expect(demoProperties.filter((p) => (p.bathrooms ?? 0) >= 2).map((p) => p.id)).toEqual(ids({ bathroomsMin: 2 }));
    expect(ids({ floorMax: 1 }).every((id) => (demoProperties.find((p) => p.id === id)!.floor ?? 99) <= 1)).toBe(true);
  });

  it('ignores price ranges in the mixed "all" scope', () => {
    const withPrice = { ...base, priceMax: 1000 };
    expect(filtersForScope(withPrice, 'all').priceMax).toBeUndefined();
    expect(filtersForScope(withPrice, 'rent').priceMax).toBe(1000);
    expect(catalogHref('all', withPrice)).toBe('/nekretnine');
    expect(catalogHref('rent', withPrice)).toBe('/izdavanje?cijenaDo=1000');
  });
});
