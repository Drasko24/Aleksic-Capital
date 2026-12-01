import type { Metadata } from 'next';
import { CatalogView, catalogCopy } from '@/components/catalog/CatalogView';

export const metadata: Metadata = {
  title: catalogCopy.sale.title,
  description: catalogCopy.sale.intro,
  alternates: { canonical: '/prodaja' },
};

export default async function SalePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <CatalogView transaction="sale" searchParams={await searchParams} />;
}
