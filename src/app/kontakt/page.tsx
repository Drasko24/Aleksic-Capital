import type { Metadata } from 'next';
import { InquiryForm } from '@/components/contact/InquiryForm';
import { Icon, type IconName } from '@/components/ui/Icon';
import { agency } from '@/config/agency';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Kontakt',
  description: 'Kontaktirajte agenciju Aleksić Capital u vezi sa kupovinom, prodajom ili zakupom stana.',
  alternates: { canonical: '/kontakt' },
};

const topics = ['Kupovina', 'Prodaja', 'Zakup', 'Izdavanje', 'Ostalo'];

function Row({ icon, label, children }: { icon: IconName; label?: string; children: React.ReactNode }) {
  return (
    <div className={styles.row}>
      <Icon name={icon} size={24} className={styles.rowIcon} />
      <div className={styles.rowBody}>
        {label && <dt className={styles.rowLabel}>{label}</dt>}
        <dd className={styles.rowValue}>{children}</dd>
      </div>
    </div>
  );
}

export default function ContactPage() {
  const { phones, email, address, workingHours } = agency.contact;

  return (
    <>
      <header className={styles.header}>
        <div className={`container ${styles.headerInner}`}>
          <p className={styles.eyebrow}>Aleksić Capital / Kontakt</p>
          <h1 className={styles.title}>Razgovarajmo o vašim planovima.</h1>
          <p className={styles.intro}>
            Bilo da tražite novi dom ili želite da prodate svoju nekretninu, tu smo za vas.
          </p>
        </div>
      </header>

      <div className={styles.split}>
        <aside className={styles.details} aria-labelledby="details-title">
          <div className={styles.detailsInner}>
            <h2 id="details-title" className={styles.panelTitle}>
              Budimo u kontaktu.
            </h2>
            <p className={styles.panelLead}>Naš tim vam je na raspolaganju za sva pitanja i konsultacije.</p>
            <dl className={styles.list}>
              {phones.length > 0 && (
                <Row icon="phone" label="Pozovite nas">
                  {phones.map((p) => (
                    <a key={p} href={`tel:${p.replace(/\s/g, '')}`} className={styles.block}>
                      {p}
                    </a>
                  ))}
                </Row>
              )}
              {email && (
                <Row icon="mail" label="Pišite nam">
                  <a href={`mailto:${email}`}>{email}</a>
                </Row>
              )}
              {address && (
                <Row icon="map-pin" label="Posjetite nas">
                  {address}
                </Row>
              )}
              {workingHours && (
                <Row icon="clock" label="Radno vrijeme">
                  {workingHours}
                </Row>
              )}
              {agency.social.map((s) => (
                <Row key={s.href} icon="instagram">
                  <a href={s.href} target="_blank" rel="noopener noreferrer">
                    {s.handle}
                    <span className="visually-hidden"> (otvara se u novom prozoru)</span>
                  </a>
                </Row>
              ))}
            </dl>
          </div>
        </aside>

        <section id="upit" className={styles.formPanel} aria-labelledby="form-title">
          <div className={styles.formInner}>
            <h2 id="form-title" className={styles.formTitle}>
              Kako vam možemo pomoći?
            </h2>
            <InquiryForm topics={topics} variant="editorial" />
          </div>
        </section>
      </div>
    </>
  );
}
