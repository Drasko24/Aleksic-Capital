'use client';

import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useMemo, useTransition } from 'react';
import type { SearchFacets } from '@/lib/properties/facets';
import {
  dropInapplicable,
  filtersForScope,
  matchesFilters,
  matchesScope,
  serializeFilters,
  type CatalogScope,
  type FilterableProperty,
  type PropertyFilters,
} from '@/lib/properties/filters';
import styles from './CatalogProvider.module.css';

interface CatalogContextValue {
  scope: CatalogScope;
  filters: PropertyFilters;
  facets: SearchFacets;
  pending: boolean;
  /** Applies a filter change; resets to page 1 unless a page is given. */
  update: (changes: Partial<PropertyFilters>) => void;
  reset: () => void;
  /** Number of listings in this scope that would match the given filters (for live counts). */
  countMatches: (filters: PropertyFilters) => number;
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
export function CatalogProvider({
  scope,
  filters,
  facets,
  index,
  children,
}: {
  scope: CatalogScope;
  filters: PropertyFilters;
  facets: SearchFacets;
  index: FilterableProperty[];
  children: React.ReactNode;
}) {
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
      scope,
      filters,
      facets,
      pending,
      update: (changes) => navigate(dropInapplicable({ ...filters, page: 1, ...changes })),
      reset: () => navigate({ sort: filters.sort }),
      countMatches: (candidate) => {
        const applied = filtersForScope(candidate, scope);
        return index.filter((p) => matchesScope(p, scope) && matchesFilters(p, applied)).length;
      },
    }),
    [scope, filters, facets, index, navigate, pending],
  );

  return (
    <CatalogContext.Provider value={value}>
      <div className={styles.root} data-pending={pending || undefined} aria-busy={pending}>
        {children}
      </div>
    </CatalogContext.Provider>
  );
}
