import Link from 'next/link';
import { agency } from '@/config/agency';
import { cityIds, getCity } from '@/data/locations';
import { propertyRepository } from '@/data/repository';
import { messages } from '@/i18n';
import { plural } from '@/lib/format';
import {
  countActiveFilters,
  parseFilters,
  serializeFilters,
  transactionPath,
  type SearchParamsInput,
} from '@/lib/properties/filters';
import type { TransactionType } from '@/lib/properties/types';
import { PropertyGrid } from '../property/PropertyGrid';
import { buttonClass } from '../ui/button';
import { DemoNotice } from '../ui/DemoNotice';
import { CatalogProvider } from './CatalogProvider';
import { FilterBar } from './FilterBar';
import { Pagination } from './Pagination';
import { SortSelect } from './SortSelect';
import styles from './CatalogView.module.css';

export const catalogCopy: Record<TransactionType, { title: string; intro: string }> = {
  sale: {
    title: 'Stanovi na prodaju',
    intro: 'Garsonjere, jednosobni, dvosobni i veći stanovi na prodaju u Podgorici i primorskim gradovima.',
  },
  rent: {
    title: 'Stanovi za izdavanje',
    intro: 'Namješteni i nenamješteni stanovi za dugoročni zakup, sa jasno navedenom mjesečnom cijenom.',
  },
};

export async function CatalogView({
  transaction,
  searchParams,
}: {
  transaction: TransactionType;
  searchParams: SearchParamsInput;
}) {
  const filters = parseFilters(searchParams, cityIds);
  const [result, totals] = await Promise.all([
    propertyRepository.list(transaction, filters),
    propertyRepository.countByTransaction(),
  ]);
  const basePath = transactionPath(transaction);
  const city = filters.city ? getCity(filters.city) : undefined;
  const copy = catalogCopy[transaction];
  const activeCount = countActiveFilters(filters);

  // Switching transaction keeps location/structure/area filters but drops price (different scales).
  const otherTransaction: TransactionType = transaction === 'sale' ? 'rent' : 'sale';
  const carry = serializeFilters({ ...filters, priceMin: undefined, priceMax: undefined, page: 1 }).toString();

  return (
    <CatalogProvider filters={filters}>
      <section className={styles.head} aria-labelledby="catalog-title">
        <div className="container">
          <div className={styles.titleRow}>
            <div className={styles.titleText}>
              <h1 id="catalog-title" className={styles.title}>
                {copy.title}
                {city && <span className={styles.titleCity}> {city.locative}</span>}
              </h1>
              <p className={styles.intro}>{copy.intro}</p>
            </div>
            <nav aria-label="Vrsta ponude" className={styles.tabs}>
              {(['sale', 'rent'] as const).map((t) => {
                const path = transactionPath(t);
                const query = t === otherTransaction ? carry : serializeFilters({ ...filters, page: 1 }).toString();
                return (
                  <Link
                    key={t}
                    href={query ? `${path}?${query}` : path}
                    className={styles.tab}
                    aria-current={t === transaction ? 'page' : undefined}
                  >
                    {messages.transaction[t]}
                    <span className={`${styles.tabCount} tabular`}>{totals[t]}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
          <FilterBar transaction={transaction} />
        </div>
      </section>

      <section className={styles.results} aria-labelledby="results-count">
        <div className="container">
          <div className={styles.toolbar}>
            <p id="results-count" className={styles.count} role="status">
              <strong className="tabular">{result.total}</strong>{' '}
              {plural(result.total, ['stan', 'stana', 'stanova'])}
              {activeCount > 0 && (
                <Link href={basePath} className={styles.reset} scroll={false}>
                  Poništi filtere
                </Link>
              )}
            </p>
            <SortSelect />
          </div>

          {agency.demoMode && result.total > 0 && (
            <DemoNotice className={styles.notice}>
              Svi prikazani oglasi su demonstracijski primjeri sa ilustrativnim fotografijama, a ne stvarna ponuda
              agencije.
            </DemoNotice>
          )}

          <div data-results>
            {result.items.length > 0 ? (
              <PropertyGrid properties={result.items} priorityCount={3} headingLevel="h2" />
            ) : (
              <div className={styles.empty}>
                <h2 className={styles.emptyTitle}>Nema stanova koji odgovaraju izabranim filterima</h2>
                <p className={styles.emptyText}>
                  Pokušajte sa širim rasponom cijene ili površine, drugom lokacijom ili pogledajte ponudu za{' '}
                  {transaction === 'sale' ? 'izdavanje' : 'prodaju'}.
                </p>
                <div className={styles.emptyActions}>
                  <Link href={basePath} className={buttonClass()}>
                    Poništi filtere
                  </Link>
                  <Link
                    href={carry ? `${transactionPath(otherTransaction)}?${carry}` : transactionPath(otherTransaction)}
                    className={buttonClass({ variant: 'secondary' })}
                  >
                    {messages.transaction[otherTransaction]} ({totals[otherTransaction]}{' '}
                    {plural(totals[otherTransaction], messages.property.propertiesCount)})
                  </Link>
                </div>
              </div>
            )}
            <Pagination basePath={basePath} filters={filters} page={result.page} pageCount={result.pageCount} />
          </div>
        </div>
      </section>
    </CatalogProvider>
  );
}
