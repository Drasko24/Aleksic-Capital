import type { MetadataRoute } from 'next';
import { agency, siteUrl } from '@/config/agency';

export default function robots(): MetadataRoute.Robots {
  // While the site shows demonstration content it must not be indexed.
  if (agency.demoMode) return { rules: { userAgent: '*', disallow: '/' } };
  return { rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/sacuvano'] }, sitemap: `${siteUrl}/sitemap.xml` };
}
