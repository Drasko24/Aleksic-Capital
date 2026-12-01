import type { PropertySummary } from '@/lib/properties/types';
import { PropertyCard } from './PropertyCard';
import styles from './PropertyGrid.module.css';

interface PropertyGridProps {
  properties: PropertySummary[];
  showTransaction?: boolean;
  /** Number of leading cards to load eagerly (above the fold). */
  priorityCount?: number;
  headingLevel?: 'h2' | 'h3';
}

export function PropertyGrid({ properties, showTransaction, priorityCount = 0, headingLevel }: PropertyGridProps) {
  return (
    <ul role="list" className={styles.grid}>
      {properties.map((property, index) => (
        <li key={property.id}>
          <PropertyCard
            property={property}
            showTransaction={showTransaction}
            priority={index < priorityCount}
            headingLevel={headingLevel}
          />
        </li>
      ))}
    </ul>
  );
}
