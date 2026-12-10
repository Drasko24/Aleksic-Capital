import Link from 'next/link';
import { serializeFilters, type PropertyFilters } from '@/lib/properties/filters';
import { Icon } from '../ui/Icon';
import styles from './Pagination.module.css';

interface PaginationProps {
  basePath: string;
  filters: PropertyFilters;
  page: number;
  pageCount: number;
}

export function Pagination({ basePath, filters, page, pageCount }: PaginationProps) {
  if (pageCount <= 1) return null;
  const href = (p: number) => {
    const query = serializeFilters({ ...filters, page: p }).toString();
    return query ? `${basePath}?${query}` : basePath;
  };
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1);

  return (
    <nav className={styles.pagination} aria-label="Stranice rezultata">
      {page > 1 ? (
        <Link href={href(page - 1)} className={styles.step} rel="prev">
          <Icon name="arrow-left" size={18} />
          Prethodna
        </Link>
      ) : (
        <span className={styles.spacer} />
      )}
      <ol role="list" className={styles.pages}>
        {pages.map((p) => (
          <li key={p}>
            <Link
              href={href(p)}
              className={styles.page}
              aria-current={p === page ? 'page' : undefined}
              aria-label={`Strana ${p}`}
            >
              {p}
            </Link>
          </li>
        ))}
      </ol>
      {page < pageCount ? (
        <Link href={href(page + 1)} className={styles.step} rel="next">
          Sljedeća
          <Icon name="arrow-right" size={18} />
        </Link>
      ) : (
        <span className={styles.spacer} />
      )}
    </nav>
  );
}
