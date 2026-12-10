import { describe, expect, it } from 'vitest';
import { buildFacets, citiesWithListings, defaultCity } from './facets';
import type { FilterableProperty } from './filters';

const p = (city: string, district?: string) => ({ location: { city, district }, kind: 'apartment' }) as unknown as FilterableProperty;
const CONFIGURED = ['podgorica', 'budva', 'tivat', 'bar'];

describe('gradovi u filteru dolaze iz oglasa', () => {
  it('samo gradovi sa oglasima, redom iz konfiguracije', () => {
    expect(citiesWithListings([p('bar'), p('podgorica'), p('bar')], CONFIGURED)).toEqual(['podgorica', 'bar']);
  });
  it('novi grad se pojavljuje čim dobije oglas, čak i ako nije u konfiguraciji (abecedno, iza poznatih)', () => {
    expect(citiesWithListings([p('podgorica'), p('niksic'), p('kotor')], CONFIGURED)).toEqual(['podgorica', 'kotor', 'niksic']);
  });
  it('bez oglasa nema gradova', () => expect(citiesWithListings([], CONFIGURED)).toEqual([]));
  it('buildFacets nosi gradove', () => expect(buildFacets([p('podgorica', 'Pobrežje')], CONFIGURED).cities).toEqual(['podgorica']));
});

describe('podrazumijevani grad', () => {
  it('samo jedan grad sa oglasima → on je izabran', () => expect(defaultCity({ cities: ['podgorica'] })).toBe('podgorica'));
  it('dva ili više gradova, ili nijedan → nema podrazumijevanog', () => {
    expect(defaultCity({ cities: ['podgorica', 'budva'] })).toBeUndefined();
    expect(defaultCity({ cities: [] })).toBeUndefined();
  });
});
