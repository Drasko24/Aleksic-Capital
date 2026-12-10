import type { Property, NearbyKind } from '@/lib/properties/types';
import { Icon, type IconName } from '../ui/Icon';
import styles from './LocationSection.module.css';

const GROUPS: { kind: NearbyKind; title: string; icon: IconName }[] = [
  { kind: 'school', title: 'Škole i obrazovanje', icon: 'school' },
  { kind: 'supermarket', title: 'Samoposluge', icon: 'cart' },
  { kind: 'service', title: 'Osnovne usluge', icon: 'info' },
];

const distance = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m)} m`);

/**
 * "Lokacija i okruženje": only distances and places present in the listing data
 * (`location.distanceToCenterM`, `location.nearby`). Renders nothing when there are none —
 * nothing is estimated and no street address is shown.
 */
export function LocationSection({ property, place }: { property: Property; place: string }) {
  const { distanceToCenterM, nearby = [] } = property.location;
  const groups = GROUPS.map((g) => ({ ...g, items: nearby.filter((n) => n.kind === g.kind) })).filter(
    (g) => g.items.length > 0,
  );
  if (distanceToCenterM === undefined && groups.length === 0) return null;

  return (
    <section aria-labelledby="okruzenje" className={styles.section}>
      <h2 id="okruzenje" className={styles.title}>
        Lokacija i okruženje
      </h2>
      <p className={styles.place}>
        <Icon name="map-pin" size={16} />
        {place}
      </p>
      <div className={styles.grid}>
        {distanceToCenterM !== undefined && (
          <div className={styles.group}>
            <h3 className={styles.groupTitle}>
              <Icon name="target" size={18} />
              Centar grada
            </h3>
            <p className={`${styles.big} tabular`}>{distance(distanceToCenterM)}</p>
          </div>
        )}
        {groups.map((g) => (
          <div key={g.kind} className={styles.group}>
            <h3 className={styles.groupTitle}>
              <Icon name={g.icon} size={18} />
              {g.title}
            </h3>
            <ul role="list" className={styles.list}>
              {g.items.map((n) => (
                <li key={`${n.name}-${n.distanceM}`}>
                  <span>{n.name}</span>
                  <span className="tabular">{distance(n.distanceM)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
