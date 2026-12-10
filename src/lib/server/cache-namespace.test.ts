import { describe, expect, it } from 'vitest';

// server-only i drizzle se ne učitavaju: testira se samo čista funkcija.
import { vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('./db', () => ({ getDb: () => ({}) }));
const { namespaceOf } = await import('./cache-namespace');

describe('namespaceOf', () => {
  const base = 'postgres://ac_app:Tajna123@localhost:5433/ac_dev';
  it('stabilan, 16 hex znakova, bez credentials', () => {
    const ns = namespaceOf(base, 16384);
    expect(ns).toMatch(/^[0-9a-f]{16}$/);
    expect(namespaceOf(base, 16384)).toBe(ns);
    expect(namespaceOf('postgres://drugi:Druga456@localhost:5433/ac_dev', 16384)).toBe(ns); // credentials ne utiču
    expect(ns).not.toContain('Tajna');
  });
  it('razlikuje ime baze, port, host i OID (instance sa istim imenom baze)', () => {
    const ns = namespaceOf(base, 16384);
    expect(namespaceOf(base.replace('ac_dev', 'ac_test'), 16384)).not.toBe(ns);
    expect(namespaceOf(base.replace('5433', '5434'), 16384)).not.toBe(ns);
    expect(namespaceOf(base.replace('localhost', 'db.interni'), 16384)).not.toBe(ns);
    expect(namespaceOf(base, 24577)).not.toBe(ns);
  });
});
