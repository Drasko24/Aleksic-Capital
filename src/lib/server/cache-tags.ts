import 'server-only';
import { revalidateTag } from 'next/cache';

// Tagovi javnog keša (plan §8). `catalog` = indeks svih objavljenih oglasa (lista, filteri, početna, sitemap, API),
// `property:<slug>` = detalj jednog oglasa. Svaka mutacija oglasa ili fotografija mora pozvati invalidaciju.
export const CATALOG_TAG = 'catalog';
export const propertyTag = (slug: string) => `property:${slug}`;

/**
 * Trenutno ističe keš za dati oglas (i katalog). Za Route Handler i testove; Server Actions (faza 5)
 * koriste `updateTag` nad istim tagovima. Pri promjeni sluga poslati i stari i novi.
 */
export function invalidateProperties(slugs: string[] = []): void {
  revalidateTag(CATALOG_TAG, { expire: 0 });
  for (const slug of new Set(slugs)) revalidateTag(propertyTag(slug), { expire: 0 });
}
