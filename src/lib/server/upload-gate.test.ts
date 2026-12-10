import { describe, expect, it } from 'vitest';
import { createUploadGate } from './upload-gate';

describe('upload gate', () => {
  const mk = () => createUploadGate({ perUser: 2, global: 3, maxBytes: 100 });

  it('po korisniku najviše 2; drugi korisnik nije pogođen', () => {
    const g = mk();
    const a1 = g.enter('a', 10);
    const a2 = g.enter('a', 10);
    expect('release' in a1 && 'release' in a2).toBe(true);
    expect(g.enter('a', 10)).toEqual({ refused: 'user_limit' });
    expect('release' in g.enter('b', 10)).toBe(true);
  });
  it('globalni limit i budžet bajtova', () => {
    const g = mk();
    g.enter('a', 10); g.enter('b', 10); g.enter('c', 10);
    expect(g.enter('d', 10)).toEqual({ refused: 'global_limit' });
    const g2 = mk();
    expect('release' in g2.enter('a', 90)).toBe(true);
    expect(g2.enter('b', 11)).toEqual({ refused: 'bytes_limit' });
  });
  it('release je idempotentan i vraća sve resurse', () => {
    const g = mk();
    const e = g.enter('a', 50) as { release: () => void };
    e.release(); e.release();
    expect(g.active).toBe(0);
    expect(g.pendingBytes).toBe(0);
    expect(g.activeFor('a')).toBe(0);
  });
});
