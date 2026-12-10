import type { MetadataRoute } from 'next';
import { siteUrl } from '@/config/agency';
import { isIndexable } from '@/config/indexing';

// Čita env pri svakom zahtjevu (ne pri buildu).
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  // Bez SITE_INDEXABLE=true sajt se ne indeksira.
  if (!isIndexable()) return { rules: { userAgent: '*', disallow: '/' } };
  return { rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/sacuvano'] }, sitemap: `${siteUrl}/sitemap.xml` };
}
