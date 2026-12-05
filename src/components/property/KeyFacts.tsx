import type { Fact, FactGroup } from '@/lib/properties/facts';
import styles from './KeyFacts.module.css';

export function KeyFacts({ facts }: { facts: Fact[] }) {
  return (
    <dl className={styles.facts}>
      {facts.map((fact) => (
        <div key={fact.label} className={styles.fact}>
          <dt className={styles.label}>{fact.label}</dt>
          <dd className={`${styles.value} tabular`}>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "Detaljne karakteristike": labelled groups of label/value rows. */
export function FactGroups({ groups }: { groups: FactGroup[] }) {
  return (
    <div className={styles.groups}>
      {groups.map((group) => (
        <section key={group.title} className={styles.group} aria-label={group.title}>
          <h3 className={styles.groupTitle}>{group.title}</h3>
          <dl className={styles.list}>
            {group.facts.map((fact) => (
              <div key={fact.label} className={styles.row}>
                <dt>{fact.label}</dt>
                <dd className="tabular">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
