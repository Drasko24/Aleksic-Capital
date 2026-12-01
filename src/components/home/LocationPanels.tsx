import Image from 'next/image';
import Link from 'next/link';
import { PARAM } from '@/lib/properties/filters';
import { plural } from '@/lib/format';
import type { City } from '@/data/locations';
import { Icon } from '../ui/Icon';
import styles from './LocationPanels.module.css';

interface LocationPanelsProps {
  cities: City[];
  /** Actual number of available sale listings per city. */
  counts: Record<string, number>;
}

export function LocationPanels({ cities, counts }: LocationPanelsProps) {
  return (
    <ul role="list" className={styles.grid}>
      {cities.map((city) => {
        const count = counts[city.id] ?? 0;
        return (
          <li key={city.id}>
            <Link href={`/prodaja?${PARAM.city}=${city.id}`} className={styles.panel}>
              <Image
                src={city.image.src}
                alt=""
                fill
                sizes="(min-width: 1024px) 24vw, 46vw"
                quality={75}
                className={styles.image}
                style={{ objectPosition: city.focus }}
              />
              <span className={styles.content}>
                <span className={styles.name}>{city.name}</span>
                <span className={styles.row}>
                  <span className={`${styles.count} tabular`}>
                    {count} {plural(count, ['stan', 'stana', 'stanova'])} na prodaju
                  </span>
                  <Icon name="arrow-right" size={20} className={styles.arrow} />
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
