import Link from 'next/link';
import { agency } from '@/config/agency';
import { Icon } from '../ui/Icon';
import { Wordmark } from './Wordmark';
import styles from './SiteFooter.module.css';

const offerLinks = [
  { href: '/prodaja', label: 'Stanovi na prodaju' },
  { href: '/izdavanje', label: 'Stanovi za izdavanje' },
  { href: '/sacuvano', label: 'Sačuvane nekretnine' },
];

const agencyLinks = [
  { href: '/o-nama', label: 'O nama' },
  { href: '/kontakt', label: 'Kontakt' },
];

export function SiteFooter() {
  const { phones, email, address } = agency.contact;
  const year = new Date().getFullYear();

  return (
    <footer className={styles.footer}>
      <div className={`container ${styles.grid}`}>
        <div className={styles.identity}>
          <Wordmark size="footer" tone="light" />
          <p className={styles.tagline}>Prodaja i izdavanje stanova u Crnoj Gori.</p>
        </div>

        <nav aria-label="Ponuda" className={styles.column}>
          <h2 className={styles.heading}>Ponuda</h2>
          <ul role="list">
            {offerLinks.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={styles.link}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Agencija" className={styles.column}>
          <h2 className={styles.heading}>Agencija</h2>
          <ul role="list">
            {agencyLinks.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={styles.link}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className={styles.column}>
          <h2 className={styles.heading}>Kontakt</h2>
          <ul role="list">
            {phones.map((p) => (
              <li key={p}>
                <a href={`tel:${p.replace(/\s/g, '')}`} className={styles.link}>
                  {p}
                </a>
              </li>
            ))}
            {email && (
              <li>
                <a href={`mailto:${email}`} className={styles.link}>
                  {email}
                </a>
              </li>
            )}
            {address && <li className={styles.plain}>{address}</li>}
            {agency.social.map((s) => (
              <li key={s.href}>
                <a href={s.href} className={styles.link} target="_blank" rel="noopener noreferrer">
                  <Icon name="instagram" size={18} />
                  {s.handle}
                  <span className="visually-hidden"> ({s.label}, otvara se u novom prozoru)</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className={`container ${styles.bottom}`}>
        <p>
          © {year} {agency.legalName ?? agency.name}
        </p>
        {agency.demoMode && (
          <p>Demonstracijska verzija sajta: prikazani oglasi i fotografije su primjeri, a ne stvarna ponuda.</p>
        )}
      </div>
    </footer>
  );
}
