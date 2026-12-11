'use client';

import { useActionState, useEffect, useRef, useState, startTransition, type FormEvent, type ReactNode } from 'react';
import { buttonClass } from '@/components/ui/button';
import form from '@/components/ui/form.module.css';
import { AMENITIES, FURNISHINGS, KINDS, STRUCTURES, TRANSACTIONS } from '@/lib/admin/property-input';
import { messages } from '@/i18n';
import type { ActionState } from '@/lib/server/admin-mutation';
import type { FormValues } from './form-values';
import { revealElement } from './reveal';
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
  /** Dodatni odjeljci (npr. fotografije i objava na stranici novog oglasa), prikazuju se poslije „Opis i kontakt“. */
  extra?: ReactNode;
  /** Dodatna dugmad za slanje u traci pri dnu (npr. „Sačuvaj i otvori pregled“); šalju `intent`. */
  secondaryActions?: ReactNode;
  /** Spoljašnje zauzeće (npr. slanje fotografija) koje onemogućava slanje obrasca. */
  busy?: boolean;
  /** Obavještava roditelja o izabranoj vrsti ponude (utiče na dozvoljene dostupnosti). */
  onTransactionChange?: (value: string) => void;
}

export function PropertyForm({ action, values, cities, agents, slugLocked, submitLabel, extra, secondaryActions, busy, onTransactionChange }: Props) {
  const [state, run, pending] = useActionState(action, null);
  const [transaction, setTransaction] = useState(String(values.transaction));
  const errors = state?.errors ?? {};
  const failed = state && !state.ok;
  const formRef = useRef<HTMLFormElement>(null);

  // Poslije slanja: scroll na poruku o uspjehu; poslije neuspjelog: scroll i fokus na prvo polje s greškom (redom kako stoje u formi); bez greške po polju, na poruku.
  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      // Uspjeh: poruka je na vrhu forme; fokus ostaje gdje je (poruka je role="status", čitač je najavljuje).
      revealElement(formRef.current?.querySelector<HTMLElement>('[role="status"]') ?? null, 'start');
      return;
    }
    const root = formRef.current;
    if (!root) return;
    const target = root.querySelector<HTMLElement>('[aria-invalid="true"]') ?? root.querySelector<HTMLElement>('[role="alert"]');
    if (!target) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    target.focus({ preventScroll: true });
  }, [state]);

  // Slanje bez automatskog reseta forme: pri grešci unos ostaje na ekranu.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const data = new FormData(event.currentTarget, submitter);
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
    <form ref={formRef} onSubmit={onSubmit} className={styles.form} noValidate>
      {failed && (
        <p role="alert" tabIndex={-1} className={`${styles.notice} ${styles.noticeError}`}>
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
          {text('title', 'Naslov', { wide: true, required: true })}
          {field({ name: 'summary', label: 'Sažetak', hint: 'Jedna ili dvije rečenice; prikazuje se u pretrazi i pregledu dijeljenja.', wide: true }, (p) => (
            <textarea {...p} name="summary" defaultValue={String(values.summary)} className={form.control} rows={3} required />
          ))}
          {select('transaction', 'Vrsta ponude', TRANSACTIONS.map((t) => [t, messages.transaction[t]]), { required: true, onChange: (v) => { setTransaction(v); onTransactionChange?.(v); } })}
          {select('kind', 'Tip nekretnine', KINDS.map((k) => [k, messages.kind[k]]), { required: true })}
          {select('structure', 'Struktura', STRUCTURES.map((k) => [k, messages.structure[k]]), { required: true })}
          {text('reference', 'Šifra oglasa', { hint: 'Neobavezno; mora biti jedinstvena.', maxLength: 40 })}
          {text('slug', 'Adresa oglasa (slug)', {
            wide: true,
            disabled: slugLocked,
            hint: slugLocked
              ? 'Zaključano poslije prve objave, da se već podijeljeni linkovi ne prekinu.'
              : 'Dio internet adrese ovog oglasa, npr. „dvosoban-stan-becici“ daje link /nekretnine/dvosoban-stan-becici. Prikazuje se samo u adresnoj traci i u linku koji se dijeli; posjetioci je ne čitaju kao tekst, ali je koristi pretraga (Google). Ostavite prazno i nastaće automatski iz naslova. Mala slova bez dijakritika, brojevi i crtice. Poslije prve objave se ne može mijenjati.',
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
          {text('energyClass', 'Energetski razred', { hint: 'Slovo iz energetskog certifikata nekretnine, od A (najefikasnije) do G, npr. B ili A+. Prikazuje se na stranici oglasa u „Detaljne karakteristike“, u grupi „Osnovni podaci“. Ako certifikat ne postoji, ostavite prazno; ne unosite procjenu.' })}
          {text('heating', 'Grijanje')}
          {text('orientation', 'Orijentacija')}
          {text('joinery', 'Stolarija', { hint: 'Vrsta prozora i vrata, npr. „PVC, trostruko staklo“ ili „aluminijum sa termoprekidom“. Prikazuje se na stranici oglasa u „Detaljne karakteristike“, u grupi „Prostor i instalacije“. Unesite samo ono što znate; prazno polje se ne prikazuje.' })}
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

      {extra}

      <div className={styles.submitBar}>
        <button type="submit" {...(secondaryActions ? { name: 'intent', value: 'save' } : {})} className={buttonClass()} disabled={pending || busy}>
          {pending || busy ? 'Čuvanje…' : submitLabel}
        </button>
        {secondaryActions}
      </div>
    </form>
  );
}
