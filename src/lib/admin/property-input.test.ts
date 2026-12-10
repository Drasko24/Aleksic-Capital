import { describe, expect, it } from 'vitest';
import {
  availabilityAllowed, canTransition, formToRaw, LIMITS, parsePropertyInput, publicationBlockers, slugify, splitParagraphs,
} from './property-input';

const ctx = { cities: ['tivat', 'budva'], agents: ['ivan-aleksic-1'] };
const base = () => ({
  title: 'Stan u Tivtu', summary: 'Kratak sažetak oglasa.', description: [], transaction: 'sale', kind: 'apartment', structure: 'studio',
  city: 'tivat', area: '40', amenities: [], priceNegotiable: false,
});
const parse = (over: Record<string, unknown> = {}) => parsePropertyInput({ ...base(), ...over }, ctx);
const errorsOf = (over: Record<string, unknown>) => {
  const r = parse(over);
  if (r.ok) throw new Error('očekivana greška, a unos je prošao');
  return r.errors;
};

describe('zod .strict(): nepoznata polja se odbijaju', () => {
  it('dodatno polje (npr. publication, role, isDemo) daje grešku, ne tiho prolazi', () => {
    for (const extra of ['publication', 'featured', 'isDemo', 'id', 'role', 'slugLocked']) {
      const e = errorsOf({ [extra]: 'x' });
      expect(e[extra], extra).toBe('Nepoznato polje.');
    }
  });
  it('valjan minimalni unos prolazi i normalizuje prazne vrijednosti', () => {
    const r = parse({ price: '', district: '  ', floor: '' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.price).toBeUndefined();
      expect(r.value.district).toBeUndefined();
    }
  });
});

describe('granice jednake CHECK-ovima u bazi', () => {
  it('površina > 0 (property_area_check), najviše dvije decimale', () => {
    expect(errorsOf({ area: '0' }).area).toBeTruthy();
    expect(errorsOf({ area: '-3' }).area).toBeTruthy();
    expect(errorsOf({ area: '' }).area).toBeTruthy();
    expect(errorsOf({ area: 'abc' }).area).toBeTruthy();
    expect(errorsOf({ area: '12.345' }).area).toBeTruthy();
    expect(errorsOf({ area: String(LIMITS.area + 1) }).area).toBeTruthy();
    expect(parse({ area: '0.01' }).ok).toBe(true);
    expect(parse({ area: '54,5' }).ok).toBe(true);
  });
  it('cijena ≥ 0 i cijeli euri (price_cents ≥ 0)', () => {
    expect(errorsOf({ price: '-1' }).price).toBeTruthy();
    expect(errorsOf({ price: '10.5' }).price).toBeTruthy();
    expect(errorsOf({ price: String(LIMITS.priceEur + 1) }).price).toBeTruthy();
    expect(parse({ price: '0' }).ok).toBe(true);
  });
  it('sprat ≤ ukupno spratova (property_floor_check)', () => {
    expect(errorsOf({ floor: '5', totalFloors: '3' }).floor).toBeTruthy();
    expect(parse({ floor: '3', totalFloors: '3' }).ok).toBe(true);
    expect(parse({ floor: '3' }).ok).toBe(true);
  });
  it('godina izgradnje 1800–2100 (property_year_built_check)', () => {
    expect(errorsOf({ yearBuilt: '1799' }).yearBuilt).toBeTruthy();
    expect(errorsOf({ yearBuilt: '2101' }).yearBuilt).toBeTruthy();
    expect(parse({ yearBuilt: '1800' }).ok).toBe(true);
    expect(parse({ yearBuilt: '2100' }).ok).toBe(true);
  });
  it('polja za izdavanje samo uz izdavanje (property_rent_fields_check)', () => {
    for (const f of ['deposit', 'availableFrom', 'minimumLeaseMonths']) {
      const v = f === 'availableFrom' ? '2027-05-01' : '3';
      expect(errorsOf({ transaction: 'sale', [f]: v })[f], f).toBeTruthy();
      expect(parse({ transaction: 'rent', [f]: v }).ok, f).toBe(true);
    }
  });
  it('minimalni zakup ≥ 1, brojevi nisu negativni (property_counts_check)', () => {
    expect(errorsOf({ transaction: 'rent', minimumLeaseMonths: '0' }).minimumLeaseMonths).toBeTruthy();
    for (const f of ['bedrooms', 'bathrooms', 'parkingSpaces', 'distanceToCenterM']) expect(errorsOf({ [f]: '-1' })[f], f).toBeTruthy();
  });
  it('smallint se ne prelijeva (nikad 500 iz baze)', () => {
    expect(errorsOf({ floor: '40000', totalFloors: '40000' }).floor).toBeTruthy();
    expect(errorsOf({ totalFloors: '99999' }).totalFloors).toBeTruthy();
  });
  it('slug po property_slug_format_check; datum mora postojati', () => {
    for (const bad of ['Veliko-Slovo', 'dvije--crtice', '-pocetak', 'kraj-', 'ć-š', 'sa razmakom']) expect(errorsOf({ slug: bad }).slug, bad).toBeTruthy();
    expect(parse({ slug: 'stan-u-tivtu-2' }).ok).toBe(true);
    expect(errorsOf({ transaction: 'rent', availableFrom: '2027-02-31' }).availableFrom).toBeTruthy();
    expect(errorsOf({ transaction: 'rent', availableFrom: '01.05.2027' }).availableFrom).toBeTruthy();
  });
  it('pogodnosti samo iz liste; nepoznati grad i član tima se odbijaju', () => {
    expect(errorsOf({ amenities: ['jacuzzi'] }).amenities).toBeTruthy();
    expect(errorsOf({ amenities: ['terrace', 'terrace'] }).amenities).toBeTruthy();
    expect(errorsOf({ city: 'niksic' }).city).toBeTruthy();
    expect(errorsOf({ agentSlug: 'nepoznat' }).agentSlug).toBeTruthy();
    expect(parse({ agentSlug: 'ivan-aleksic-1' }).ok).toBe(true);
  });
  it('obavezna polja i dužine', () => {
    expect(errorsOf({ title: '   ' }).title).toBeTruthy();
    // naslov i sažetak nemaju ograničenje dužine (briga vlasnika); samo ne smiju biti prazni
    expect(parse({ title: 'ab', summary: 'x' }).ok).toBe(true);
    expect(parse({ title: 'x'.repeat(500), summary: 'y'.repeat(2000) }).ok).toBe(true);
    expect(errorsOf({ summary: '' }).summary).toBeTruthy();
    expect(errorsOf({ transaction: '' }).transaction).toBeTruthy();
    expect(errorsOf({ kind: 'zamak' }).kind).toBeTruthy();
    expect(errorsOf({ description: Array(LIMITS.paragraphs + 1).fill('x') }).description).toBeTruthy();
    expect(errorsOf({ energyClass: 'H' }).energyClass).toBeTruthy();
    expect(parse({ energyClass: 'A+' }).ok).toBe(true);
  });
  it('potpuno pogrešan oblik ulaza daje poruke, ne izuzetak', () => {
    for (const bad of [null, undefined, 'tekst', 42, [], { title: { $gt: '' } }]) {
      const r = parsePropertyInput(bad, ctx);
      expect(r.ok).toBe(false);
    }
  });
});

describe('FormData → sirovi unos', () => {
  it('amenities je lista, description pasusi, nepotvrđena kvačica je false, Next interna polja se preskaču', () => {
    const fd = new FormData();
    fd.set('title', 'T');
    fd.append('amenities', 'terrace');
    fd.append('amenities', 'elevator');
    fd.set('description', 'A\r\n\r\nB\n\n\n\nC');
    fd.set('$ACTION_ID_abc', '');
    const raw = formToRaw(fd);
    expect(raw.amenities).toEqual(['terrace', 'elevator']);
    expect(raw.description).toEqual(['A', 'B', 'C']);
    expect(raw.priceNegotiable).toBe(false);
    expect('$ACTION_ID_abc' in raw).toBe(false);
  });
  it('splitParagraphs', () => expect(splitParagraphs('  \n\n x \n\n')).toEqual(['x']));
});

describe('slug', () => {
  it('crnogorska latinica i dijakritici', () => {
    expect(slugify('Dvosoban stan u Đenovićima, blizu mora!')).toBe('dvosoban-stan-u-djenovicima-blizu-mora');
    expect(slugify('ČĆŠŽ stan')).toBe('ccsz-stan');
    expect(slugify('***')).toBe('oglas');
    expect(slugify('a'.repeat(300)).length).toBeLessThanOrEqual(LIMITS.slug);
  });
});

describe('prelazi statusa', () => {
  it('draft→published, published→archived, archived→published; sve drugo zabranjeno', () => {
    expect(canTransition('draft', 'published')).toBe(true);
    expect(canTransition('published', 'archived')).toBe(true);
    expect(canTransition('archived', 'published')).toBe(true);
    for (const [a, b] of [['draft', 'archived'], ['published', 'draft'], ['archived', 'draft'], ['draft', 'draft'], ['published', 'published']] as const) {
      expect(canTransition(a, b), `${a}→${b}`).toBe(false);
    }
  });
  it('prodato samo za prodaju, izdato samo za izdavanje', () => {
    expect(availabilityAllowed('sale', 'sold')).toBe(true);
    expect(availabilityAllowed('rent', 'sold')).toBe(false);
    expect(availabilityAllowed('rent', 'rented')).toBe(true);
    expect(availabilityAllowed('sale', 'rented')).toBe(false);
    expect(availabilityAllowed('rent', 'reserved')).toBe(true);
  });
});

describe('uslovi objave', () => {
  const ok = { title: 'T', kind: 'apartment', transaction: 'sale', city: 'tivat', area: 40, imageCount: 1 };
  it('sve ispunjeno → bez razloga', () => expect(publicationBlockers(ok)).toEqual([]));
  it('bez fotografije je zaključano', () => expect(publicationBlockers({ ...ok, imageCount: 0 })).toHaveLength(1));
  it('svaki uslov zasebno blokira', () => {
    for (const patch of [{ title: ' ' }, { kind: '' }, { transaction: '' }, { city: '' }, { area: 0 }, { area: null }]) {
      expect(publicationBlockers({ ...ok, ...patch }).length, JSON.stringify(patch)).toBe(1);
    }
  });
});
