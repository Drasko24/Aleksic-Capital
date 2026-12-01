import type { Metadata } from 'next';
import Image from 'next/image';
import { InquiryForm } from '@/components/contact/InquiryForm';
import { Icon } from '@/components/ui/Icon';
import { agency } from '@/config/agency';
import { siteImages } from '@/data/images';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Kontakt',
  description: 'Kontaktirajte agenciju Aleksić Capital u vezi sa kupovinom, prodajom ili zakupom stana.',
  alternates: { canonical: '/kontakt' },
};

const topics = ['Kupovina stana', 'Zakup stana', 'Prodaja mog stana', 'Izdavanje mog stana', 'Drugo'];

export default function ContactPage() {
  const { phone, email, address, workingHours } = agency.contact;
  const missing = [!phone && 'telefon', !email && 'e-mail adresa', !address && 'adresa'].filter(Boolean);
  const image = siteImages.editorialFacade;

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Kontakt</h1>
        <p className={styles.intro}>
          Pišite nam u vezi sa kupovinom ili zakupom stana, kao i ako želite da prodate ili izdate svoju nekretninu.
        </p>
      </header>

      <div className={styles.grid}>
        <section className={styles.formPanel} aria-labelledby="form-title">
          <h2 id="form-title" className={styles.panelTitle}>
            Pošaljite upit
          </h2>
          <InquiryForm topics={topics} />
        </section>

        <aside className={styles.details} aria-labelledby="details-title">
          <h2 id="details-title" className={styles.panelTitle}>
            Kontakt podaci
          </h2>
          <dl className={styles.list}>
            {phone && (
              <div>
                <dt>Telefon</dt>
                <dd>
                  <a href={`tel:${phone.replace(/\s/g, '')}`}>{phone}</a>
                </dd>
              </div>
            )}
            {email && (
              <div>
                <dt>E-mail</dt>
                <dd>
                  <a href={`mailto:${email}`}>{email}</a>
                </dd>
              </div>
            )}
            {address && (
              <div>
                <dt>Adresa</dt>
                <dd>{address}</dd>
              </div>
            )}
            {workingHours && (
              <div>
                <dt>Radno vrijeme</dt>
                <dd>{workingHours}</dd>
              </div>
            )}
            {agency.social.map((s) => (
              <div key={s.href}>
                <dt>{s.label}</dt>
                <dd>
                  <a href={s.href} target="_blank" rel="noopener noreferrer" className={styles.social}>
                    <Icon name="instagram" size={18} />
                    {s.handle}
                    <span className="visually-hidden"> (otvara se u novom prozoru)</span>
                  </a>
                </dd>
              </div>
            ))}
          </dl>
          {missing.length > 0 && (
            <p className={styles.pending}>
              Zvanični kontakt podaci agencije ({missing.join(', ')}) biće objavljeni nakon potvrde.
            </p>
          )}
          <figure className={styles.figure}>
            <div className={styles.media}>
              <Image
                src={image.src}
                alt={image.alt}
                fill
                sizes="(min-width: 1024px) 34vw, 92vw"
                quality={75}
                className={styles.image}
              />
            </div>
            <figcaption className={styles.caption}>Ilustrativna fotografija</figcaption>
          </figure>
        </aside>
      </div>
    </div>
  );
}
