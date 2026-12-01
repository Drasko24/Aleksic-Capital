import type { Fact } from '@/lib/properties/facts';
import styles from './KeyFacts.module.css';

export function KeyFacts({ facts }: { facts: Fact[] }) {
  return (
    <dl className={styles.facts} style={{ '--fact-count': facts.length } as React.CSSProperties}>
      {facts.map((fact) => (
        <div key={fact.label} className={styles.fact}>
          <dt className={styles.label}>{fact.label}</dt>
          <dd className={`${styles.value} tabular`}>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DetailedFacts({ facts }: { facts: Fact[] }) {
  return (
    <dl className={styles.list}>
      {facts.map((fact) => (
        <div key={fact.label} className={styles.row}>
          <dt>{fact.label}</dt>
          <dd className="tabular">{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}
