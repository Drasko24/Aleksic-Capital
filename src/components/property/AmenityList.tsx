import { messages } from '@/i18n';
import type { AmenityId } from '@/lib/properties/types';
import { Icon, type IconName } from '../ui/Icon';
import styles from './AmenityList.module.css';

const ICONS: Record<AmenityId, IconName> = {
  terrace: 'terrace',
  balcony: 'balcony',
  'sea-view': 'waves',
  elevator: 'elevator',
  parking: 'parking',
  garage: 'car',
  'air-conditioning': 'snowflake',
  'central-heating': 'flame',
  'underfloor-heating': 'flame',
  storage: 'box',
  'new-build': 'building',
  'pets-allowed': 'paw',
  'near-beach': 'umbrella',
  'video-surveillance': 'camera',
};

/** Amenities as quiet architectural tiles: icon + label on the secondary surface. */
export function AmenityList({ amenities }: { amenities: AmenityId[] }) {
  return (
    <ul role="list" className={styles.list}>
      {amenities.map((a) => (
        <li key={a} className={styles.item}>
          <Icon name={ICONS[a]} size={22} className={styles.icon} />
          <span>{messages.amenity[a]}</span>
        </li>
      ))}
    </ul>
  );
}
