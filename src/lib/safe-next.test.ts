import { describe, expect, it } from 'vitest';
import { safeNext } from './safe-next';

describe('safeNext (open redirect)', () => {
  it('prihvata samo interne admin putanje', () => {
    expect(safeNext('/admin')).toBe('/admin');
    expect(safeNext('/admin/tim')).toBe('/admin/tim');
  });
  it('sve ostalo vodi na /admin', () => {
    for (const bad of [undefined, '', '/', '/prodaja', '//evil.com', '/admin//evil.com', 'https://evil.com', '/admin/../x', '/admin?x=1', '\\evil', '/admin%2F%2Fevil', 'javascript:alert(1)']) {
      expect(safeNext(bad as string | undefined), String(bad)).toBe('/admin');
    }
  });
});
