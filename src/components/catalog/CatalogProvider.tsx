'use client';

import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useMemo, useTransition } from 'react';
import { serializeFilters, type PropertyFilters } from '@/lib/properties/filters';
import styles from './CatalogProvider.module.css';

interface CatalogContextValue {
  filters: PropertyFilters;
  pending: boolean;
  /** Applies a filter change; resets to page 1 unless a page is given. */
  update: (changes: Partial<PropertyFilters>) => void;
  reset: () => void;
}

const CatalogContext = createContext<CatalogContextValue | null>(null);

export function useCatalog(): CatalogContextValue {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error('useCatalog must be used inside <CatalogProvider>');
  return ctx;
}

/**
 * Owns catalog URL state. Filters are parsed on the server and passed in;
 * changes are pushed to the URL and the server re-renders the results.
 */
export function CatalogProvider({ filters, children }: { filters: PropertyFilters; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  const navigate = useCallback(
    (next: Partial<PropertyFilters>) => {
      const query = serializeFilters(next).toString();
      startTransition(() => {
        router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
      });
    },
    [pathname, router],
  );

  const value = useMemo<CatalogContextValue>(
    () => ({
      filters,
      pending,
      update: (changes) => navigate({ ...filters, page: 1, ...changes }),
      reset: () => navigate({ sort: filters.sort }),
    }),
    [filters, navigate, pending],
  );

  return (
    <CatalogContext.Provider value={value}>
      <div className={styles.root} data-pending={pending || undefined} aria-busy={pending}>
        {children}
      </div>
    </CatalogContext.Provider>
  );
}
