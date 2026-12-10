import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CatalogView, catalogCopy } from '@/components/catalog/CatalogView';
import { PARAM } from '@/lib/properties/filters';

export const metadata: Metadata = {
  title: catalogCopy.all.title,
  description: catalogCopy.all.intro,
  alternates: { canonical: '/nekretnine' },
};

const TRANSACTION_PATHS: Record<string, string> = {
  prodaja: '/prodaja',
  izdavanje: '/izdavanje',
  sve: '/nekretnine',
};

/**
 * Catalog of all listings (sales and rentals together).
 * Also the target of the homepage search form (GET, works without JavaScript):
 * a `transakcija` param forwards to the matching catalog with the remaining filters.
 */
export default async function AllPropertiesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const transaction = params[PARAM.transaction];
  if (transaction !== undefined) {
    const forward = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      const v = Array.isArray(value) ? value[0] : value;
      if (key !== PARAM.transaction && v) forward.set(key, v);
    }
    const path = TRANSACTION_PATHS[Array.isArray(transaction) ? transaction[0]! : transaction] ?? '/nekretnine';
    const query = forward.toString();
    redirect(query ? `${path}?${query}` : path);
  }
  return <CatalogView scope="all" searchParams={params} />;
}
