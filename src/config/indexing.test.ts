import { afterEach, describe, expect, it, vi } from 'vitest';
import robots from '@/app/robots';
import { isIndexable } from './indexing';

afterEach(() => vi.unstubAllEnvs());

describe('SITE_INDEXABLE (indeksiranje je odvojeno od demo moda)', () => {
  it('podrazumijevano (bez env-a) i za sve osim "true": noindex', () => {
    for (const v of [undefined, '', 'false', '1', 'TRUE', 'yes']) expect(isIndexable({ SITE_INDEXABLE: v }), String(v)).toBe(false);
  });
  it('samo "true" dozvoljava indeksiranje', () => {
    expect(isIndexable({ SITE_INDEXABLE: 'true' })).toBe(true);
  });
  it('robots.txt: bez SITE_INDEXABLE zabranjuje sve, bez sitemap-a', () => {
    vi.stubEnv('SITE_INDEXABLE', 'false');
    expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } });
  });
  it('robots.txt: SITE_INDEXABLE=true dozvoljava javni dio, zatvara /api/ i /sacuvano i navodi sitemap', () => {
    vi.stubEnv('SITE_INDEXABLE', 'true');
    const r = robots();
    expect(r.rules).toMatchObject({ allow: '/', disallow: ['/api/', '/sacuvano'] });
    expect(r.sitemap).toMatch(/\/sitemap\.xml$/);
  });
});
