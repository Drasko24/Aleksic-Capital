import { agency } from '@/config/agency';
import { formatPrice } from '@/lib/format';
import type { Property } from '@/lib/properties/types';
import { InquiryForm } from '../contact/InquiryForm';
import { buttonClass } from '../ui/button';
import { Icon } from '../ui/Icon';
import styles from './ContactPanel.module.css';

export function ContactPanel({ property }: { property: Property }) {
  const { phone, whatsapp } = agency.contact;
  return (
    <aside className={styles.panel} aria-labelledby="upit-title" id="upit">
      <div className={styles.head}>
        <h2 id="upit-title" className={styles.title}>
          Zainteresovani ste za ovaj stan?
        </h2>
        <p className={styles.summary}>
          <span>{property.title}</span>
          <strong className="tabular">{formatPrice(property.price)}</strong>
        </p>
      </div>

      {(phone || whatsapp) && (
        <div className={styles.direct}>
          {phone && (
            <a href={`tel:${phone.replace(/\s/g, '')}`} className={buttonClass({ variant: 'secondary', size: 'small' })}>
              <Icon name="phone" size={18} />
              Pozovite
            </a>
          )}
          {whatsapp && (
            <a
              href={`https://wa.me/${whatsapp}`}
              className={buttonClass({ variant: 'secondary', size: 'small' })}
              target="_blank"
              rel="noopener noreferrer"
            >
              WhatsApp
            </a>
          )}
        </div>
      )}

      <InquiryForm
        property={{ title: property.title, path: `/nekretnine/${property.slug}` }}
        defaultMessage={`Zdravo, zanima me oglas „${property.title}". Molim vas za više informacija i termin za razgledanje.`}
      />
    </aside>
  );
}
