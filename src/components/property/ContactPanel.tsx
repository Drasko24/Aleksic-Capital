import { siteUrl } from '@/config/agency';
import { listingContactActions, type ContactAction } from '@/lib/contact';
import { formatPrice } from '@/lib/format';
import type { Property } from '@/lib/properties/types';
import { InquiryForm } from '../contact/InquiryForm';
import { Icon, type IconName } from '../ui/Icon';
import styles from './ContactPanel.module.css';

const actionIcon: Record<ContactAction['kind'], IconName> = { phone: 'phone', email: 'mail', whatsapp: 'message' };

/**
 * Contact panel beside the description: direct actions for every channel configured in
 * src/config/agency.ts (none are shown while no channel is verified), then the inquiry /
 * viewing-request form. No agent names, photos or numbers are invented.
 */
export function ContactPanel({ property }: { property: Property }) {
  const path = `/nekretnine/${property.slug}`;
  const actions = listingContactActions({ title: property.title, reference: property.reference, url: `${siteUrl}${path}` });

  return (
    <aside className={styles.panel} aria-labelledby="upit-title" id="upit">
      <div className={styles.head}>
        <h2 id="upit-title" className={styles.title}>
          Zakažite razgledanje
        </h2>
        <p className={styles.summary}>
          <span>{property.title}</span>
          <strong className="tabular">{formatPrice(property.price)}</strong>
        </p>
      </div>

      {actions.length > 0 && (
        <div className={styles.direct}>
          {actions.map((a) => (
            <a
              key={a.kind}
              href={a.href}
              className={styles.action}
              {...(a.external && { target: '_blank', rel: 'noopener noreferrer' })}
            >
              <Icon name={actionIcon[a.kind]} size={18} />
              {a.label}
            </a>
          ))}
        </div>
      )}

      <InquiryForm
        property={{ title: property.title, path }}
        defaultMessage={`Zdravo, zanima me oglas „${property.title}". Molim vas za više informacija i termin za razgledanje.`}
      />
    </aside>
  );
}
