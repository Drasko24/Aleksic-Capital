'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { plural } from '@/lib/format';
import type { PropertySummary } from '@/lib/properties/types';
import { clearSaved, useHydrated, useSavedIds } from '@/lib/saved/store';
import { PropertyGrid } from '../property/PropertyGrid';
import { buttonClass } from '../ui/button';
import styles from './SavedList.module.css';

type LoadState = { key: string; items: PropertySummary[] } | { key: string; error: true };

export function SavedList() {
  const hydrated = useHydrated();
  const ids = useSavedIds();
  const key = ids.join(',');
  const [state, setState] = useState<LoadState | null>(null);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    fetch(`/api/nekretnine?ids=${encodeURIComponent(key)}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: { items: PropertySummary[] }) => setState({ key, items: data.items }))
      .catch((error: Error) => {
        if (error.name !== 'AbortError') setState({ key, error: true });
      });
    return () => controller.abort();
  }, [key]);

  if (!hydrated || (key && state?.key !== key && !state)) {
    return <p className={styles.loading}>Učitavanje sačuvanih nekretnina…</p>;
  }

  if (!key) {
    return (
      <div className={styles.empty}>
        <h2 className={styles.emptyTitle}>Još nemate sačuvanih nekretnina</h2>
        <p className={styles.emptyText}>
          Dodirnite ikonu srca na oglasu da biste ga sačuvali. Sačuvani oglasi ostaju u ovom pregledaču, bez
          registracije, pa ih kasnije možete lako uporediti.
        </p>
        <div className={styles.actions}>
          <Link href="/prodaja" className={buttonClass()}>
            Stanovi na prodaju
          </Link>
          <Link href="/izdavanje" className={buttonClass({ variant: 'secondary' })}>
            Stanovi za izdavanje
          </Link>
        </div>
      </div>
    );
  }

  if (state && 'error' in state) {
    return (
      <p className={styles.loading} role="alert">
        Sačuvane nekretnine trenutno nije moguće učitati. Pokušajte ponovo kasnije.
      </p>
    );
  }

  // Keep the order in which properties were saved (most recent first) and drop removed ones immediately.
  const items = (state?.items ?? []).filter((p) => ids.includes(p.id));
  items.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  const missing = ids.length - (state?.items.length ?? 0);

  return (
    <>
      <div className={styles.toolbar}>
        <p className={styles.count} role="status">
          <strong className="tabular">{items.length}</strong> {plural(items.length, ['sačuvana nekretnina', 'sačuvane nekretnine', 'sačuvanih nekretnina'])}
        </p>
        <button type="button" className={buttonClass({ variant: 'secondary', size: 'small' })} onClick={clearSaved}>
          Ukloni sve
        </button>
      </div>
      {missing > 0 && state && state.key === key && (
        <p className={styles.notice}>
          {missing} {plural(missing, ['oglas više nije dostupan', 'oglasa više nijesu dostupna', 'oglasa više nije dostupno'])}.
        </p>
      )}
      <PropertyGrid properties={items} showTransaction headingLevel="h2" />
    </>
  );
}
