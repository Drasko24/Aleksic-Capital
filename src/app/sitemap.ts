import type { MetadataRoute } from 'next';
import { agency, siteUrl } from '@/config/agency';
import { propertyRepository } from '@/data/repository';

// Dinamičan: novi oglasi su u sitemapu bez builda, a build ne traži bazu.
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const slugs = await propertyRepository.listSlugs();
  const pages = ['', '/nekretnine', '/prodaja', '/izdavanje', '/o-nama', '/kontakt', ...agency.team.map((m) => `/tim/${m.slug}`)];
  return [
    ...pages.map((p) => ({ url: `${siteUrl}${p}` })),
    ...slugs.map((slug) => ({ url: `${siteUrl}/nekretnine/${slug}` })),
  ];
}
