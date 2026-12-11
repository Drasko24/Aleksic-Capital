import Link from 'next/link';
import { agency } from '@/config/agency';
import { versioned } from '@/config/assets';
import { Icon, type IconName } from '../ui/Icon';
import { MessengerLink } from './MessengerLink';
import styles from './ContactSection.module.css';

/** Google Maps link to the office coordinates (the map itself is the static illustration in /images/map). */
function mapUrls({ lat, lng }: { lat: number; lng: number }) {
  return { open: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` };
}

const socialIcon = (label: string): IconName => (label === 'Instagram' ? 'instagram' : 'arrow-up-right');

interface Action {
  label: string;
  href: string;
  icon: IconName;
  external?: boolean;
  primary?: boolean;
}

/**
 * Light homepage contact section (Taluma reference): contact rows and direct actions on
 * the left, a muted interactive map on the right. Every row, button and the map appear
 * only when the matching value is configured in src/config/agency.ts — nothing is invented.
 */
export function ContactSection() {
  const { phones, email, whatsapp, viber, address, workingHours, coordinates } = agency.contact;
  const map = coordinates ? mapUrls(coordinates) : null;
  const { legalName, registrationNumber } = agency;
  const missing = [
    !address && 'adresa kancelarije',
    !workingHours && 'radno vrijeme',
    phones.length === 0 && 'telefon',
    !email && 'e-mail',
    !legalName && 'podaci o kompaniji',
  ].filter(Boolean);

  const rows: { label: string; content: React.ReactNode }[] = [];
  if (address) rows.push({ label: 'Kancelarija', content: address });
  if (workingHours) rows.push({ label: 'Radno vrijeme', content: workingHours });
  if (phones.length > 0) {
    rows.push({
      label: 'Telefon',
      content: phones.map((p, i) => (
        <span key={p}>
          {i > 0 && ' · '}
          <a href={`tel:${p.replace(/[^\d+]/g, '')}`}>{p}</a>
        </span>
      )),
    });
  }
  if (email) rows.push({ label: 'E-mail', content: <a href={`mailto:${email}`}>{email}</a> });
  if (legalName) {
    rows.push({
      label: 'Kompanija',
      content: registrationNumber ? `${legalName} · PIB ${registrationNumber}` : legalName,
    });
  }


  const actions: Action[] = [];
  if (map) actions.push({ label: 'Otvori u mapama', href: map.open, icon: 'map-pin', external: true });
  // The inquiry form is always available (it states honestly whether sending works).
  actions.push({ label: 'Pošaljite upit', href: '/kontakt#upit', icon: 'mail', primary: actions.length === 0 });

  // The two buttons sit with the contact details from 768px; on phones, when there is a map, they follow it
  // (between the map and the footer). Both copies are the same links; CSS shows exactly one, and the hidden
  // one is display: none, so it is neither read nor focusable.
  const actionButtons = (className: string) => (
    <div className={className}>
      {actions.map((a) =>
        a.external || a.href.startsWith('viber:') ? (
          <a
            key={a.label}
            href={a.href}
            className={`${styles.action} ${a.primary ? styles.primary : ''}`}
            {...(a.external && { target: '_blank', rel: 'noopener noreferrer' })}
          >
            <Icon name={a.icon} size={18} />
            {a.label}
          </a>
        ) : (
          <Link key={a.label} href={a.href} className={`${styles.action} ${a.primary ? styles.primary : ''}`}>
            <Icon name={a.icon} size={18} />
            {a.label}
          </Link>
        ),
      )}
    </div>
  );

  return (
    <section className={styles.section} aria-labelledby="contact-title" data-map={map ? '' : undefined}>
      <div className={`container ${styles.grid}`}>
        <div className={styles.intro}>
          <p className={styles.eyebrow}>Kontakt</p>
          <h2 id="contact-title" className={styles.title}>
            <span className={styles.titleLine}>Kontaktirajte nas ili</span>{' '}
            <span className={styles.titleLine}>posjetite našu kancelariju.</span>
          </h2>
        </div>

        <div className={styles.details}>
          {rows.length > 0 && (
            <dl className={styles.rows}>
              {rows.map((r) => (
                <div key={r.label} className={styles.row}>
                  <dt>{r.label}</dt>
                  <dd>{r.content}</dd>
                </div>
              ))}
            </dl>
          )}

          {(agency.social.length > 0 || whatsapp.length > 0 || viber.length > 0) && (
            <ul role="list" className={styles.social} aria-label="Društvene mreže">
              <li>
                <MessengerLink channel="whatsapp" numbers={whatsapp} />
              </li>
              <li>
                <MessengerLink channel="viber" numbers={viber} />
              </li>
              {agency.social.map((s) => (
                <li key={s.href}>
                  <a href={s.href} target="_blank" rel="noopener noreferrer" className={styles.socialLink}>
                    <Icon name={socialIcon(s.label)} size={18} />
                    <span className="visually-hidden">
                      {s.label} {s.handle} (otvara se u novom prozoru)
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}

          {actionButtons(`${styles.actions} ${map ? styles.actionsInline : ''}`)}

          {missing.length > 0 && (
            <p className={styles.pending}>Ostali kontakt podaci ({missing.join(', ')}) biće objavljeni nakon potvrde.</p>
          )}
        </div>

        {map && (
          <a
            className={styles.map}
            href={map.open}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Mapa sa lokacijom kancelarije, Iva Vizina, Podgorica. Otvori u Google mapama (otvara se u novom prozoru)"
          >
            {/* Static SVG illustrations: next/image optimisation adds nothing for vector files. */}
            {/* eslint-disable @next/next/no-img-element */}
            {/* Day and night illustrations: the hidden one is never downloaded (lazy + display: none). */}
            <img src={versioned('/images/map/mapa.svg')} alt="" width={1460} height={1024} loading="lazy" className={styles.mapDay} />
            <img src={versioned('/images/map/mapa-night.svg')} alt="" width={1460} height={1024} loading="lazy" className={styles.mapNight} />
            {/* eslint-enable @next/next/no-img-element */}
          </a>
        )}

        {map && actionButtons(`${styles.actions} ${styles.actionsAfterMap}`)}
      </div>
    </section>
  );
}
