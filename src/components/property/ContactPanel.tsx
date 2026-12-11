import { agency, siteUrl } from '@/config/agency';
import { listingContactActions, type ContactAction } from '@/lib/contact';
import { formatPrice } from '@/lib/format';
import type { Property } from '@/lib/properties/types';
import { InquiryForm } from '../contact/InquiryForm';
import { Icon, type IconName } from '../ui/Icon';
import styles from './ContactPanel.module.css';
import { PhotoImage } from '../ui/PhotoImage';

const actionIcon: Record<ContactAction['kind'], IconName> = { phone: 'phone', email: 'mail', whatsapp: 'message' };

/**
 * Contact panel beside the description. Top: the responsible agent (property.agentSlug, taken from
 * agency.team) or — while the listing has no assigned agent — the agency team, with the configured
 * working hours. Then direct actions for every verified channel and the inquiry / viewing form.
 * Agents are never assigned at random and no titles or hours are invented.
 */
export function ContactPanel({ property }: { property: Property }) {
  const path = `/nekretnine/${property.slug}`;
  const agent = agency.team.find((member) => member.slug === property.agentSlug);
  const people = agent ? [agent] : agency.team;
  const hours = agency.contact.workingHours;
  const actions = listingContactActions({ title: property.title, reference: property.reference, url: `${siteUrl}${path}` });

  return (
    <aside className={styles.panel} aria-labelledby="upit-title" id="upit">
      <div className={styles.agent}>
        <ul role="list" className={styles.avatars} aria-hidden={agent ? undefined : true}>
          {people.map((person) => (
            <li key={person.slug} className={styles.avatar}>
              <PhotoImage
                src={person.photo.src}
                alt={agent ? person.photo.alt : ''}
                width={96}
                height={128}
                quality={70}
                className={styles.photo}
              />
            </li>
          ))}
        </ul>
        <div className={styles.person}>
          <p className={styles.eyebrow}>{agent ? 'Vaš savjetnik' : 'Tim agencije'}</p>
          <p className={styles.name}>{agent ? agent.name : agency.name}</p>
          <p className={styles.role}>{agent ? agent.role : 'Savjetnici za nekretnine'}</p>
        </div>
      </div>
      {hours && (
        <p className={styles.hours}>
          <Icon name="clock" size={16} />
          <span>
            Dostupni: <span className="tabular">{hours}</span>
          </span>
        </p>
      )}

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
        submitStyle="arrow-chip"
        property={{ title: property.title, path }}
        defaultMessage={`Zdravo, zanima me oglas „${property.title}". Molim vas za više informacija i termin za razgledanje.`}
      />
    </aside>
  );
}
