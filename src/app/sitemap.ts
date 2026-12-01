import type { MetadataRoute } from 'next';
import { siteUrl } from '@/config/agency';
import { propertyRepository } from '@/data/repository';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const slugs = await propertyRepository.listSlugs();
  const pages = ['', '/prodaja', '/izdavanje', '/o-nama', '/kontakt'];
  return [
    ...pages.map((p) => ({ url: `${siteUrl}${p}` })),
    ...slugs.map((slug) => ({ url: `${siteUrl}/nekretnine/${slug}` })),
  ];
}
