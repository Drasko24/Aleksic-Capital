import Link from 'next/link';
import { agency } from '@/config/agency';
import { cityIds, getCity } from '@/data/locations';
import { propertyRepository } from '@/data/repository';
import { plural } from '@/lib/format';
import { buildFacets } from '@/lib/properties/facets';
import {
  catalogHref,
  filtersForScope,
  parseFilters,
  scopePath,
  type CatalogScope,
  type SearchParamsInput,
} from '@/lib/properties/filters';
import { PropertyGrid } from '../property/PropertyGrid';
import { buttonClass } from '../ui/button';
import { DemoNotice } from '../ui/DemoNotice';
import { Icon } from '../ui/Icon';
import { ActiveFilters } from './ActiveFilters';
import { CatalogProvider } from './CatalogProvider';
import { FilterBar } from './FilterBar';
import { Pagination } from './Pagination';
import { SortSelect } from './SortSelect';
import styles from './CatalogView.module.css';

export const catalogCopy: Record<CatalogScope, { title: string; intro: string }> = {
  all: {
    title: 'Sve nekretnine',
    intro: 'Stanovi na prodaju i za izdavanje u Podgorici i primorskim gradovima.',
  },
  sale: {
    title: 'Stanovi na prodaju',
    intro: 'Garsonjere, jednosobni, dvosobni i veći stanovi na prodaju u Podgorici i primorskim gradovima.',
  },
  rent: {
    title: 'Stanovi za izdavanje',
    intro: 'Namješteni i nenamješteni stanovi za dugoročni zakup, sa jasno navedenom mjesečnom cijenom.',
  },
};

const listingForms = ['oglas', 'oglasa', 'oglasa'] as const;

/** Shared catalog for /nekretnine (all), /prodaja and /izdavanje. All state lives in URL params. */
export async function CatalogView({ scope, searchParams }: { scope: CatalogScope; searchParams: SearchParamsInput }) {
  const filters = parseFilters(searchParams, cityIds);
  const [result, totals, index] = await Promise.all([
    propertyRepository.list(scope, filters),
    propertyRepository.countByTransaction(),
    propertyRepository.listFilterIndex(),
  ]);
  const facets = buildFacets(index);
  const basePath = scopePath(scope);
  const city = filters.city ? getCity(filters.city) : undefined;
  const copy = catalogCopy[scope];
  const scopeTotals = { all: totals.sale + totals.rent, sale: totals.sale, rent: totals.rent };

  return (
    <CatalogProvider scope={scope} filters={filters} facets={facets} index={index}>
      <section className={styles.head} aria-labelledby="catalog-title">
        <div className="container">
          <nav aria-label="Putanja" className={styles.breadcrumb}>
            <ol role="list">
              <li>
                <Link href="/">Početna</Link>
              </li>
              <li aria-current="page">{copy.title}</li>
            </ol>
          </nav>
          <div className={styles.titleRow}>
            <div className={styles.titleText}>
              <h1 id="catalog-title" className={styles.title}>
                {copy.title}
                {city && <span className={styles.titleCity}> {city.locative}</span>}
              </h1>
              <p className={styles.intro}>{copy.intro}</p>
            </div>
            <p className={styles.total}>
              <span className={`${styles.totalNumber} tabular`}>{scopeTotals[scope]}</span>{' '}
              {plural(scopeTotals[scope], listingForms)}
            </p>
          </div>
        </div>
      </section>

      <FilterBar totals={scopeTotals} />

      <section className={styles.results} aria-labelledby="results-count">
        <div className="container">
          <div className={styles.toolbar}>
            <div className={styles.summary}>
              <p id="results-count" className={styles.count} role="status">
                <strong className="tabular">{result.total}</strong>{' '}
                {plural(result.total, ['nekretnina', 'nekretnine', 'nekretnina'])}
              </p>
              <ActiveFilters />
            </div>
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
              <PropertyGrid
                properties={result.items}
                priorityCount={3}
                headingLevel="h2"
                showTransaction
              />
            ) : (
              <div className={styles.empty}>
                <h2 className={styles.emptyTitle}>Nema nekretnina koje odgovaraju izabranim filterima</h2>
                <p className={styles.emptyText}>
                  Pokušajte sa širim rasponom cijene ili površine, drugom lokacijom ili pogledajte cijelu ponudu.
                </p>
                <div className={styles.emptyActions}>
                  <Link href={basePath} className={buttonClass()} scroll={false}>
                    Poništi filtere
                  </Link>
                  {scope !== 'all' && (
                    <Link href={catalogHref('all', { ...filters, page: 1 })} className={buttonClass({ variant: 'secondary' })}>
                      Prikaži sve nekretnine
                      <Icon name="arrow-right" size={18} />
                    </Link>
                  )}
                </div>
              </div>
            )}
            <Pagination
              basePath={basePath}
              filters={filtersForScope(filters, scope)}
              page={result.page}
              pageCount={result.pageCount}
            />
          </div>
        </div>
      </section>
    </CatalogProvider>
  );
}
