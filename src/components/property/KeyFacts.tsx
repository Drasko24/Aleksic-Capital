import type { Fact, FactGroup } from '@/lib/properties/facts';
import { Icon } from '../ui/Icon';
import styles from './KeyFacts.module.css';

/** Primary specification strip: one horizontal run of icon + label + value cells. */
export function KeyFacts({ facts }: { facts: Fact[] }) {
  return (
    <dl className={styles.facts}>
      {facts.map((fact) => (
        <div key={fact.label} className={styles.fact}>
          {fact.icon && <Icon name={fact.icon} size={22} className={styles.icon} />}
          <div className={styles.text}>
            <dt className={styles.label}>{fact.label}</dt>
            <dd className={`${styles.value} tabular`}>{fact.value}</dd>
          </div>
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
