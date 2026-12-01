import { messages } from '@/i18n';
import type { AmenityId } from '@/lib/properties/types';
import { Icon } from '../ui/Icon';
import styles from './AmenityList.module.css';

export function AmenityList({ amenities }: { amenities: AmenityId[] }) {
  return (
    <ul role="list" className={styles.list}>
      {amenities.map((a) => (
        <li key={a} className={styles.item}>
          <Icon name="check" size={18} className={styles.icon} />
          {messages.amenity[a]}
        </li>
      ))}
    </ul>
  );
}
