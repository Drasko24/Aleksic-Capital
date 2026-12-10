import 'server-only';
import { revalidateTag, updateTag } from 'next/cache';

// Tagovi javnog keša (plan §8). `catalog` = indeks svih objavljenih oglasa (lista, filteri, početna, sitemap, API),
// `property:<slug>` = detalj jednog oglasa. Svaka mutacija oglasa ili fotografija mora pozvati invalidaciju.
export const CATALOG_TAG = 'catalog';
export const propertyTag = (slug: string) => `property:${slug}`;

/**
 * Trenutno ističe keš za dati oglas (i katalog) iz Route Handlera (upload fotografija, faza 6).
 * Server Actions koriste `updatePropertyCache` (`updateTag`). Pri promjeni sluga poslati i stari i novi.
 */
export function invalidateProperties(slugs: string[] = []): void {
  revalidateTag(CATALOG_TAG, { expire: 0 });
  for (const slug of new Set(slugs)) revalidateTag(propertyTag(slug), { expire: 0 });
}

/**
 * Server Action invalidacija (`updateTag`): prvi sljedeći zahtjev vidi novo stanje. Zove se TEK poslije uspješnog
 * DB commita (admin-mutation.ts); `updateTag` van Server Actiona baca grešku.
 */
export function updatePropertyCache(slugs: string[] = []): void {
  updateTag(CATALOG_TAG);
  for (const slug of new Set(slugs)) updateTag(propertyTag(slug));
}
