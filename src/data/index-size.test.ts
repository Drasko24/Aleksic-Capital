// Plan §8: veličina serijalizovanog indeksa za 500 reprezentativnih oglasa (limit unosa u Data Cache).
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { demoProperties } from './fixtures/properties';
import { toIndexEntry } from '@/lib/properties/repository';
import type { PropertyIndexEntry } from '@/lib/properties/types';

function build(n: number): PropertyIndexEntry[] {
  return Array.from({ length: n }, (_, i) => {
    const base = demoProperties[i % demoProperties.length]!;
    // Najgori slučaj: ID/slug realne dužine (UUID), cover sa /media ključem i ?mw=.
    const uuid = `${(i + 1).toString(16).padStart(8, '0')}-1c2d-4e3f-8a9b-0c1d2e3f4a5b`;
    const entry = toIndexEntry({ ...base, id: `p-${uuid}`, slug: `${base.slug}-${i}` });
    return { ...entry, cover: entry.cover && { ...entry.cover, src: `/media/properties/p-${uuid}/${uuid}?mw=1440` } };
  });
}

describe('veličina indeksa', () => {
  it('500 oglasa staje u Data Cache sa velikom rezervom, i mnogo je manja od punih oglasa', () => {
    const index = JSON.stringify(build(500));
    const full = JSON.stringify(
      Array.from({ length: 500 }, (_, i) => ({ ...demoProperties[i % demoProperties.length]!, id: `p-${i}` })),
    );
    const kb = (s: string) => Math.round(Buffer.byteLength(s) / 1024);
    const line = `indeks 500 oglasa: ${kb(index)} KiB; puni oglasi 500: ${kb(full)} KiB; po oglasu ${Math.round(Buffer.byteLength(index) / 500)} B`;
    console.log(line);
    if (process.env.INDEX_SIZE_OUT) writeFileSync(process.env.INDEX_SIZE_OUT, line + '\n');
    expect(Buffer.byteLength(index)).toBeLessThan(2 * 1024 * 1024); // Next Data Cache: 2 MB po unosu
    expect(Buffer.byteLength(index)).toBeLessThan(Buffer.byteLength(full) / 2);
  });
  it('indeks ne sadrži opis ni punu galeriju', () => {
    const s = JSON.stringify(build(3));
    expect(s).not.toContain('"description"');
    expect(s).not.toContain('"images"');
  });
});
