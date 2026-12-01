import type { Metadata } from 'next';
import { CatalogView, catalogCopy } from '@/components/catalog/CatalogView';

export const metadata: Metadata = {
  title: catalogCopy.rent.title,
  description: catalogCopy.rent.intro,
  alternates: { canonical: '/izdavanje' },
};

export default async function RentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <CatalogView transaction="rent" searchParams={await searchParams} />;
}
