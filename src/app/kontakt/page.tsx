import type { Metadata } from 'next';
import { InquiryForm } from '@/components/contact/InquiryForm';
import { OfficeMap } from '@/components/contact/OfficeMap';
import { BrandIcon } from '@/components/ui/BrandIcon';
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
      <span className={styles.rowIcon} aria-hidden="true">
        <Icon name={icon} size={20} />
      </span>
      <div className={styles.rowBody}>
        {label && <dt className={styles.rowLabel}>{label}</dt>}
        <dd className={styles.rowValue}>{children}</dd>
      </div>
    </div>
  );
}

export default function ContactPage() {
  const { phones, email, address, workingHours, whatsapp, viber } = agency.contact;
  const digits = (p: string) => p.replace(/[^\d+]/g, '');

  return (
    <div className={styles.page}>
      <div className={styles.grid}>
        <aside className={styles.card} aria-labelledby="details-title">
          <div className={styles.cardBody}>
            <h1 id="details-title" className={styles.cardTitle}>
              Budimo u kontaktu.
            </h1>
            <p className={styles.lead}>Naš tim vam je na raspolaganju za sva pitanja i konsultacije.</p>
            <dl className={styles.list}>
              {phones.length > 0 && (
                <Row icon="phone" label="Pozovite nas">
                  {phones.map((p, i) => (
                    <span key={p} className={styles.phone}>
                      <a href={`tel:${digits(p)}`}>{p}</a>
                      {(whatsapp[i] || viber[i]) && (
                        <span className={styles.quick}>
                          {whatsapp[i] && (
                            <a
                              href={`https://wa.me/${whatsapp[i]}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={styles.quickLink}
                            >
                              <BrandIcon name="whatsapp" size={16} />
                              <span className="visually-hidden">WhatsApp {p} (otvara se u novom prozoru)</span>
                            </a>
                          )}
                          {viber[i] && (
                            <a href={`viber://chat?number=%2B${viber[i]}`} className={styles.quickLink}>
                              <BrandIcon name="viber" size={16} />
                              <span className="visually-hidden">Viber {p}</span>
                            </a>
                          )}
                        </span>
                      )}
                    </span>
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
                <Row key={s.href} icon="instagram" label={s.label}>
                  <a href={s.href} target="_blank" rel="noopener noreferrer">
                    {s.handle}
                    <span className="visually-hidden"> (otvara se u novom prozoru)</span>
                  </a>
                </Row>
              ))}
            </dl>
          </div>
          <OfficeMap />
        </aside>

        <section id="upit" className={styles.card} aria-labelledby="form-title">
          <div className={styles.cardBody}>
            <h2 id="form-title" className={styles.cardTitle}>
              Kako vam možemo pomoći?
            </h2>
            <InquiryForm topics={topics} variant="editorial" />
          </div>
        </section>
      </div>
    </div>
  );
}
