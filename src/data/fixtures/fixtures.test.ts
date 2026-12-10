import { describe, expect, it } from 'vitest';
import { cityIds } from '../locations';
import { demoProperties } from './properties';

describe('demo fixtures', () => {
  it('are all marked as demonstration listings with valid data', () => {
    const slugs = new Set<string>();
    for (const p of demoProperties) {
      expect(p.isDemo).toBe(true);
      expect(p.slug.startsWith('demo-')).toBe(true);
      expect(slugs.has(p.slug)).toBe(false);
      slugs.add(p.slug);
      expect(cityIds).toContain(p.location.city);
      expect(p.images.length).toBeGreaterThan(0);
      expect(p.images.every((img) => img.illustrative && img.alt.length > 10)).toBe(true);
      if (p.transaction === 'rent') expect(p.price?.period).toBe('month');
    }
  });
});
