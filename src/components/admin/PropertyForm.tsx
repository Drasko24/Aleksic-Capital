'use client';

import { useActionState, useState, startTransition, type FormEvent, type ReactNode } from 'react';
import { buttonClass } from '@/components/ui/button';
import form from '@/components/ui/form.module.css';
import { AMENITIES, FURNISHINGS, KINDS, STRUCTURES, TRANSACTIONS } from '@/lib/admin/property-input';
import { messages } from '@/i18n';
import type { ActionState } from '@/lib/server/admin-mutation';
import type { FormValues } from './form-values';
import styles from '@/app/admin/admin.module.css';

type Action = (prev: ActionState | null, formData: FormData) => Promise<ActionState>;

interface Props {
  action: Action;
  values: FormValues;
  cities: { id: string; name: string }[];
  agents: { slug: string; name: string }[];
  /** Slug je zaključan poslije prve objave. */
  slugLocked?: boolean;
  submitLabel: string;
}

export function PropertyForm({ action, values, cities, agents, slugLocked, submitLabel }: Props) {
  const [state, run, pending] = useActionState(action, null);
  const [transaction, setTransaction] = useState(String(values.transaction));
  const errors = state?.errors ?? {};
  const failed = state && !state.ok;

  // Slanje bez automatskog reseta forme: pri grešci unos ostaje na ekranu.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => run(data));
  }

  // Obična funkcija, ne komponenta: komponenta definisana u renderu bi se pri svakom renderu remountovala i brisala unos.
  const field = ({ name, label, hint, wide }: { name: string; label: string; hint?: string; wide?: boolean }, children: (p: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode) => {
    const err = errors[name];
    return (
      <div key={name} className={`${form.field} ${wide ? styles.span2 : ''}`}>
        <label htmlFor={`f-${name}`} className={form.label}>{label}</label>
        {children({ id: `f-${name}`, ...(err ? { 'aria-invalid': true as const } : {}), 'aria-describedby': [hint ? `h-${name}` : '', err ? `e-${name}` : ''].filter(Boolean).join(' ') || undefined })}
        {hint && <p id={`h-${name}`} className={form.hint}>{hint}</p>}
        {err && <p id={`e-${name}`} className={form.error}>{err}</p>}
      </div>
    );
  };
  const text = (name: string, label: string, opts: { type?: string; hint?: string; inputMode?: 'numeric' | 'decimal'; wide?: boolean; required?: boolean; disabled?: boolean; maxLength?: number } = {}) => (
    field({ name, label, hint: opts.hint, wide: opts.wide }, (p) => (
      <input {...p} name={name} type={opts.type ?? 'text'} inputMode={opts.inputMode} defaultValue={String(values[name] ?? '')} className={form.control} required={opts.required} disabled={opts.disabled} maxLength={opts.maxLength} autoComplete="off" />
    ))
  );
  const select = (name: string, label: string, options: [string, string][], opts: { required?: boolean; onChange?: (v: string) => void; blank?: string } = {}) => (
    field({ name, label }, (p) => (
      <select {...p} name={name} defaultValue={String(values[name] ?? '')} className={`${form.control} ${form.select}`} required={opts.required} onChange={opts.onChange ? (e) => opts.onChange!(e.target.value) : undefined}>
        <option value="">{opts.blank ?? 'Izaberite'}</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    ))
  );
  const rent = transaction === 'rent';

  return (
    <form onSubmit={onSubmit} className={styles.form} noValidate>
      {failed && (
        <p role="alert" className={`${styles.notice} ${styles.noticeError}`}>
          {state.message ?? 'Izmjene nisu sačuvane.'}
        </p>
      )}
      {state?.ok && (
        <p role="status" className={`${styles.notice} ${styles.noticeOk}`}>
          {state.message}
          {state.warning && <> <strong>{state.warning}</strong></>}
        </p>
      )}

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>Osnovno</legend>
        <div className={styles.grid}>
          {text('title', 'Naslov', { wide: true, required: true, maxLength: 140 })}
          {field({ name: 'summary', label: 'Sažetak', hint: 'Jedna ili dvije rečenice; prikazuje se u pretrazi i pregledu dijeljenja.', wide: true }, (p) => (
            <textarea {...p} name="summary" defaultValue={String(values.summary)} className={form.control} rows={3} maxLength={300} required />
          ))}
          {select('transaction', 'Vrsta ponude', TRANSACTIONS.map((t) => [t, messages.transaction[t]]), { required: true, onChange: setTransaction })}
          {select('kind', 'Tip nekretnine', KINDS.map((k) => [k, messages.kind[k]]), { required: true })}
          {select('structure', 'Struktura', STRUCTURES.map((k) => [k, messages.structure[k]]), { required: true })}
          {text('reference', 'Šifra oglasa', { hint: 'Neobavezno; mora biti jedinstvena.', maxLength: 40 })}
          {text('slug', 'Adresa oglasa (slug)', {
            wide: true,
            disabled: slugLocked,
            hint: slugLocked ? 'Zaključano poslije prve objave.' : 'Neobavezno; ako je prazno, nastaje iz naslova. Mala slova, brojevi i crtice.',
          })}
        </div>
      </fieldset>

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>Cijena</legend>
        <div className={styles.grid}>
          {text('price', rent ? 'Mjesečna cijena (€)' : 'Cijena (€)', { inputMode: 'numeric', hint: 'Prazno znači „cijena na upit“. Cijeli iznos u eurima.' })}
          <div className={form.field}>
            <span className={form.label}>Dogovor</span>
            <label className={form.checkbox}>
              <input type="checkbox" name="priceNegotiable" defaultChecked={Boolean(values.priceNegotiable)} />
              Cijena je podložna dogovoru
            </label>
          </div>
          {rent && text('deposit', 'Depozit (€)', { inputMode: 'numeric' })}
          {rent && text('availableFrom', 'Useljivo od', { type: 'date' })}
          {rent && text('minimumLeaseMonths', 'Minimalni zakup (mjeseci)', { inputMode: 'numeric' })}
        </div>
      </fieldset>

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>Lokacija</legend>
        <div className={styles.grid}>
          {select('city', 'Grad', cities.map((c) => [c.id, c.name]), { required: true })}
          {text('district', 'Naselje', { maxLength: 120 })}
          {text('locationNote', 'Napomena o lokaciji', { wide: true, hint: 'Npr. „300 m od plaže“. Ne unosi se tačna adresa.', maxLength: 200 })}
          {text('distanceToCenterM', 'Udaljenost od centra (m)', { inputMode: 'numeric' })}
        </div>
      </fieldset>

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>Karakteristike</legend>
        <div className={`${styles.grid} ${styles.grid3}`}>
          {text('area', 'Površina (m²)', { inputMode: 'decimal', required: true })}
          {text('terraceArea', 'Terasa (m²)', { inputMode: 'decimal' })}
          {text('bedrooms', 'Spavaće sobe', { inputMode: 'numeric' })}
          {text('bathrooms', 'Kupatila', { inputMode: 'numeric' })}
          {text('floor', 'Sprat', { inputMode: 'numeric', hint: '0 je prizemlje.' })}
          {text('totalFloors', 'Ukupno spratova', { inputMode: 'numeric' })}
          {text('yearBuilt', 'Godina izgradnje', { inputMode: 'numeric' })}
          {select('furnishing', 'Namještenost', FURNISHINGS.map((f) => [f, messages.furnishing[f]]), { blank: 'Nije navedeno' })}
          {text('energyClass', 'Energetski razred', { hint: 'A do G, npr. B ili A+.' })}
          {text('heating', 'Grijanje')}
          {text('orientation', 'Orijentacija')}
          {text('joinery', 'Stolarija')}
          {text('parkingSpaces', 'Parking mjesta', { inputMode: 'numeric' })}
        </div>
      </fieldset>

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>Pogodnosti</legend>
        <div className={styles.checks}>
          {AMENITIES.map((a) => (
            <label key={a} className={form.checkbox}>
              <input type="checkbox" name="amenities" value={a} defaultChecked={values.amenities.includes(a)} />
              {messages.amenity[a]}
            </label>
          ))}
        </div>
        {errors.amenities && <p className={form.error}>{errors.amenities}</p>}
      </fieldset>

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>Opis i kontakt</legend>
        <div className={styles.grid}>
          {field({ name: 'description', label: 'Opis', hint: 'Pasusi se odvajaju praznim redom.', wide: true }, (p) => (
            <textarea {...p} name="description" defaultValue={String(values.description)} className={form.control} rows={9} />
          ))}
          {select('agentSlug', 'Odgovorna osoba', agents.map((a) => [a.slug, a.name]), { blank: 'Cijeli tim' })}
        </div>
      </fieldset>

      <div className={styles.submitBar}>
        <button type="submit" className={buttonClass()} disabled={pending}>
          {pending ? 'Čuvanje…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
