'use client';

import { useId, useRef, useState } from 'react';
import { agency } from '@/config/agency';
import {
  buildMailto,
  getInquiryChannel,
  validateInquiry,
  type InquiryErrors,
  type InquiryField,
  type InquiryInput,
} from '@/lib/inquiry';
import { buttonClass } from '../ui/button';
import { Icon } from '../ui/Icon';
import formStyles from '../ui/form.module.css';
import styles from './InquiryForm.module.css';

interface InquiryFormProps {
  /** Present when the inquiry concerns a specific listing. */
  property?: { title: string; path: string };
  /** Optional topic selector for the general contact page. */
  topics?: string[];
  defaultMessage?: string;
  submitLabel?: string;
  /** `editorial`: topic chips, outlined fields, full-width action (contact page). */
  variant?: 'default' | 'editorial';
  /** `arrow-chip`: primary button with a gold diagonal arrow in a dark chip (property page). */
  submitStyle?: 'default' | 'arrow-chip';
}

type Status = 'idle' | 'invalid' | 'mail-client' | 'unavailable';

/** Topics that show the optional location and budget fields. */
const SEARCH_TOPICS = ['Kupovina', 'Zakup'];

const FIELD_ORDER: InquiryField[] = ['name', 'email', 'phone', 'message'];

/**
 * Inquiry form with client-side validation. It never simulates delivery:
 * - with a configured agency e-mail it opens the visitor's mail client (mailto);
 * - otherwise it clearly states that online sending is not yet available.
 */
export function InquiryForm({ property, topics, defaultMessage,
  submitLabel = 'Pošaljite upit',
  variant = 'default',
  submitStyle = 'default',
}: InquiryFormProps) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<InquiryErrors>({});
  const [status, setStatus] = useState<Status>('idle');
  const channel = getInquiryChannel();
  const editorial = variant === 'editorial';
  const control = editorial ? `${formStyles.control} ${styles.outlined}` : formStyles.control;
  const [topic, setTopic] = useState(topics?.[0] ?? '');
  const showSearchFields = editorial && SEARCH_TOPICS.includes(topic);
  const instagram = agency.social.find((s) => s.label === 'Instagram');

  const fieldId = (f: string) => `${id}-${f}`;
  const errorId = (f: string) => `${id}-${f}-error`;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input: InquiryInput = {
      name: String(data.get('name') ?? ''),
      email: String(data.get('email') ?? ''),
      phone: String(data.get('phone') ?? ''),
      message: String(data.get('message') ?? ''),
      topic: data.get('topic') ? String(data.get('topic')) : undefined,
      location: showSearchFields ? String(data.get('location') ?? '') : undefined,
      budget: showSearchFields ? String(data.get('budget') ?? '') : undefined,
      propertyTitle: property?.title,
      propertyUrl: property ? `${window.location.origin}${property.path}` : undefined,
    };
    const nextErrors = validateInquiry(input);
    setErrors(nextErrors);
    const firstInvalid = FIELD_ORDER.find((f) => nextErrors[f]);
    if (firstInvalid) {
      setStatus('invalid');
      formRef.current?.querySelector<HTMLElement>(`#${CSS.escape(fieldId(firstInvalid))}`)?.focus();
      return;
    }
    if (channel.kind === 'email') {
      window.location.href = buildMailto(channel.address, input);
      setStatus('mail-client');
    } else {
      setStatus('unavailable');
    }
  }

  const describedBy = (f: InquiryField) => (errors[f] ? errorId(f) : undefined);

  return (
    <form ref={formRef} className={`${styles.form} ${editorial ? styles.editorial : ''}`} noValidate onSubmit={handleSubmit}>
      {topics && editorial && (
        <fieldset className={styles.topics}>
          <legend className={styles.topicsLegend}>Odaberite temu vašeg upita.</legend>
          <div className={styles.chips}>
            {topics.map((t) => (
              <label key={t} className={styles.chip}>
                <input type="radio" name="topic" value={t} checked={topic === t} onChange={() => setTopic(t)} />
                <span>{t}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {topics && !editorial && (
        <div className={formStyles.field}>
          <label htmlFor={fieldId('topic')} className={formStyles.label}>
            Tema upita
          </label>
          <select id={fieldId('topic')} name="topic" className={`${formStyles.control} ${formStyles.select}`}>
            {topics.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
      )}

      <div className={formStyles.field}>
        <label htmlFor={fieldId('name')} className={formStyles.label}>
          Ime i prezime
        </label>
        <input
          id={fieldId('name')}
          name="name"
          autoComplete="name"
          required
                    className={control}
          aria-invalid={Boolean(errors.name)}
          aria-describedby={describedBy('name')}
        />
        {errors.name && (
          <p id={errorId('name')} className={formStyles.error}>
            {errors.name}
          </p>
        )}
      </div>

      <div className={styles.row}>
        <div className={formStyles.field}>
          <label htmlFor={fieldId('email')} className={formStyles.label}>
            E-mail
          </label>
          <input
            id={fieldId('email')}
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            placeholder="ime@primjer.me"
            className={control}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={describedBy('email')}
          />
          {errors.email && (
            <p id={errorId('email')} className={formStyles.error}>
              {errors.email}
            </p>
          )}
        </div>
        <div className={formStyles.field}>
          <label htmlFor={fieldId('phone')} className={formStyles.label}>
            Telefon <span className={styles.optional}>(nije obavezno)</span>
          </label>
          <input
            id={fieldId('phone')}
            name="phone"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            placeholder="+382 67 123 456"
            className={control}
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={describedBy('phone')}
          />
          {errors.phone && (
            <p id={errorId('phone')} className={formStyles.error}>
              {errors.phone}
            </p>
          )}
        </div>
      </div>

      {showSearchFields && (
        <div className={styles.row}>
          <div className={formStyles.field}>
            <label htmlFor={fieldId('location')} className={formStyles.label}>
              Željena lokacija <span className={styles.optional}>(nije obavezno)</span>
            </label>
            <input
              id={fieldId('location')}
              name="location"
              autoComplete="off"
              placeholder="npr. Podgorica, Budva"
              className={control}
            />
          </div>
          <div className={formStyles.field}>
            <label htmlFor={fieldId('budget')} className={formStyles.label}>
              Budžet <span className={styles.optional}>(nije obavezno)</span>
            </label>
            <input
              id={fieldId('budget')}
              name="budget"
              autoComplete="off"
              placeholder="npr. do 150.000 €"
              className={control}
            />
          </div>
        </div>
      )}

      <div className={formStyles.field}>
        <label htmlFor={fieldId('message')} className={formStyles.label}>
          Poruka
        </label>
        <textarea
          id={fieldId('message')}
          name="message"
          required
          rows={editorial ? 4 : 5}
          defaultValue={defaultMessage}
          className={control}
          aria-invalid={Boolean(errors.message)}
          aria-describedby={describedBy('message')}
        />
        {errors.message && (
          <p id={errorId('message')} className={formStyles.error}>
            {errors.message}
          </p>
        )}
      </div>

      {channel.kind === 'unavailable' && status !== 'unavailable' && (
        <p className={styles.note}>
          <Icon name="info" size={16} />
          Online slanje upita još nije aktivirano na ovoj verziji sajta.
        </p>
      )}

      <button
        type="submit"
        className={
          submitStyle === 'arrow-chip'
            ? `${styles.submit} ${styles.arrowChip}`
            : editorial
              ? styles.submit
              : buttonClass({ block: true })
        }
      >
        {submitLabel}
        {submitStyle === 'arrow-chip' ? (
          <span className={styles.arrowDot}>
            <Icon name="arrow-up-right" size={16} />
          </span>
        ) : (
          <Icon name={editorial ? 'arrow-up-right' : 'arrow-right'} size={18} />
        )}
      </button>

      <div role="status" aria-live="polite" className={styles.statusRegion}>
        {status === 'unavailable' && (
          <div className={styles.status}>
            <p className={styles.statusTitle}>Upit nije poslat</p>
            <p>
              Slanje poruka putem sajta biće omogućeno nakon objave zvaničnih kontakt podataka agencije. Vaši podaci
              nijesu sačuvani niti proslijeđeni.
            </p>
            {instagram && (
              <p>
                Do tada agenciju možete kontaktirati putem Instagrama:{' '}
                <a href={instagram.href} target="_blank" rel="noopener noreferrer">
                  {instagram.handle}
                </a>
                .
              </p>
            )}
          </div>
        )}
        {status === 'mail-client' && channel.kind === 'email' && (
          <div className={styles.status}>
            <p className={styles.statusTitle}>Otvoren je vaš e-mail program</p>
            <p>
              Poruka je pripremljena za adresu {channel.address}. Upit je poslat tek kada ga pošaljete iz svog e-mail
              programa.
            </p>
          </div>
        )}
      </div>
    </form>
  );
}
