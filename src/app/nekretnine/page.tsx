import { redirect } from 'next/navigation';

/**
 * Target of the homepage search form (GET). Forwards to the matching catalog
 * while preserving filter params, so search works without JavaScript.
 */
export default async function SearchRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const forward = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const v = Array.isArray(value) ? value[0] : value;
    if (key !== 'transakcija' && v) forward.set(key, v);
  }
  const transaction = params.transakcija === 'izdavanje' ? '/izdavanje' : '/prodaja';
  const query = forward.toString();
  redirect(query ? `${transaction}?${query}` : transaction);
}
