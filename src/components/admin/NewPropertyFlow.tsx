'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { buttonClass } from '@/components/ui/button';
import form from '@/components/ui/form.module.css';
import { createDraftAction, publishPropertyAction, setAvailabilityAction, setFeaturedAction, updatePropertyAction } from '@/app/admin/nekretnine/actions';
import { AVAILABILITIES, MAX_FEATURED, availabilityAllowed } from '@/lib/admin/property-input';
import { messages } from '@/i18n';
import type { ActionState } from '@/lib/server/admin-mutation';
import styles from '@/app/admin/admin.module.css';
import { emptyValues } from './form-values';
import { PropertyForm } from './PropertyForm';
import { useRevealOnChange } from './reveal';
import { ACCEPT, MAX_FILE_BYTES, MAX_PHOTOS, newUploadId, sendFile, uploadWithRetry, validateFile } from './upload-client';

type Status = 'queued' | 'uploading' | 'processing' | 'done' | 'error';
interface Staged {
  key: string; // = uploadId (isti ID pri ponavljanju, pa server ne pravi duplikat)
  file: File;
  preview: string;
  status: Status;
  progress: number;
  note?: string;
}

const STATUS_TEXT: Record<Status, string> = { queued: 'Čeka na slanje', uploading: 'Šalje se', processing: 'Obrada na serveru', done: 'Poslato', error: 'Greška' };
const size = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

interface Props {
  cities: { id: string; name: string }[];
  agents: { slug: string; name: string }[];
}

/**
 * „Novi oglas“ u jednoj stranici: podaci, fotografije, objava i pregled. Fotografije se biraju odmah (redosljed = redosljed
 * slanja, prva je naslovna); pri čuvanju se kreira nacrt, pošalju se fotografije i, ako je traženo, oglas se objavi.
 * Ako neki korak ne uspije, nacrt ostaje (ne kreira se duplikat) i ponovno slanje nastavlja od preostalih koraka.
 */
export function NewPropertyFlow({ cities, agents }: Props) {
  const router = useRouter();
  const [staged, setStaged] = useState<Staged[]>([]);
  const [busy, setBusy] = useState(false);
  const [transaction, setTransaction] = useState<string>('');
  const [publishNow, setPublishNow] = useState(false);
  const [availability, setAvailability] = useState('available');
  const [featured, setFeatured] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRevealOnChange(notice);
  const createdId = useRef<string | null>(null);
  const items = useRef<Staged[]>([]);
  const input = useRef<HTMLInputElement>(null);

  const commit = (next: Staged[]) => {
    items.current = next;
    setStaged(next);
  };
  const patch = (key: string, change: Partial<Staged>) => commit(items.current.map((s) => (s.key === key ? { ...s, ...change } : s)));

  useEffect(() => () => items.current.forEach((s) => URL.revokeObjectURL(s.preview)), []);

  const add = (files: FileList | null) => {
    if (!files?.length) return;
    const next = [...items.current];
    const rejected: string[] = [];
    for (const file of Array.from(files)) {
      const error = validateFile(file) ?? (next.length >= MAX_PHOTOS ? `Oglas može imati najviše ${MAX_PHOTOS} fotografija.` : null);
      if (error) rejected.push(`${file.name}: ${error}`);
      else next.push({ key: newUploadId(), file, preview: URL.createObjectURL(file), status: 'queued', progress: 0 });
    }
    commit(next);
    setNotice(rejected.length ? rejected.join(' ') : null);
    if (input.current) input.current.value = '';
  };
  const remove = (key: string) => {
    const gone = items.current.find((s) => s.key === key);
    if (gone) URL.revokeObjectURL(gone.preview);
    commit(items.current.filter((s) => s.key !== key));
  };
  const move = (index: number, delta: -1 | 1) => {
    const next = [...items.current];
    const [m] = next.splice(index, 1);
    next.splice(index + delta, 0, m!);
    commit(next);
  };

  async function uploadAll(propertyId: string): Promise<number> {
    let failed = 0;
    // Slanje redom: redosljed u listi je redosljed u oglasu (prva je naslovna).
    for (const s of [...items.current]) {
      if (s.status === 'done') continue;
      patch(s.key, { status: 'uploading', progress: 0, note: undefined });
      const outcome = await uploadWithRetry(
        () =>
          sendFile(propertyId, s.key, s.file, (loaded, total) => {
            const p = total ? loaded / total : 0;
            patch(s.key, { progress: p, status: p >= 1 ? 'processing' : 'uploading' });
          }),
        { onRetry: (reason, n) => patch(s.key, { status: 'uploading', note: reason === 'busy' ? `Server je zauzet, ponavljam (pokušaj ${n + 1})…` : `Veza je prekinuta, ponavljam (pokušaj ${n + 1})…` }) },
      );
      if (outcome.ok) patch(s.key, { status: 'done', progress: 1, note: outcome.warning });
      else {
        failed += 1;
        patch(s.key, { status: 'error', note: outcome.message });
      }
    }
    return failed;
  }

  // Jedina Server Action koju PropertyForm zove: vodi cijeli tok i vraća stanje za prikaz (greške po poljima, poruka).
  const flow = async (_prev: ActionState | null, data: FormData): Promise<ActionState> => {
    const intent = data.get('intent') === 'preview' ? 'preview' : 'save';
    for (const k of ['intent']) data.delete(k);
    setBusy(true);
    setNotice(null);
    try {
      let id = createdId.current;
      const saved = id ? await updatePropertyAction(id, null, data) : await createDraftAction(null, data);
      if (!saved.ok) return saved;
      id = createdId.current = saved.id ?? id;
      if (!id) return { ok: false, message: 'Nacrt je kreiran, ali identifikator nije vraćen. Otvorite listu oglasa.' };

      const failed = await uploadAll(id);
      if (failed > 0) {
        return { ok: false, message: `Nacrt je sačuvan, ali ${failed} ${failed === 1 ? 'fotografija nije poslata' : 'fotografije nisu poslate'}. Pritisnite dugme za čuvanje ponovo: šalju se samo preostale, nacrt se ne udvostručuje.` };
      }

      const problems: string[] = [];
      let published = false;
      if (publishNow) {
        const r = await publishPropertyAction(id);
        published = r.ok;
        if (!r.ok) problems.push(r.message ?? 'Objava nije uspjela.');
      }
      if (availability !== 'available') {
        const f = new FormData();
        f.set('availability', availability);
        const r = await setAvailabilityAction(id, null, f);
        if (!r.ok) problems.push(r.message ?? 'Dostupnost nije sačuvana.');
      }
      if (featured && published) {
        const f = new FormData();
        f.set('featured', 'true');
        const r = await setFeaturedAction(id, null, f);
        if (!r.ok) problems.push(r.message ?? 'Isticanje nije sačuvano.');
      }
      if (problems.length > 0) {
        // Nacrt i fotografije su sačuvani; ostatak se podešava na stranici oglasa.
        router.push(`/admin/nekretnine/${id}?novo=1`);
        return { ok: true, message: `Nacrt je sačuvan. ${problems.join(' ')}` };
      }
      router.push(intent === 'preview' ? `/admin/nekretnine/${id}/pregled` : `/admin/nekretnine/${id}?novo=1`);
      return { ok: true, message: published ? 'Oglas je objavljen.' : 'Nacrt je sačuvan.' };
    } finally {
      setBusy(false);
    }
  };

  const hasPhotos = staged.length > 0;
  const full = staged.length >= MAX_PHOTOS;
  const transactionKey = transaction === 'rent' ? 'rent' : 'sale';

  const extra = (
    <>
      <fieldset className={styles.section} id="fotografije" disabled={busy}>
        <legend className={styles.sectionTitle}>Fotografije ({staged.length} od {MAX_PHOTOS})</legend>
        <p className={form.hint}>JPEG, PNG ili WebP, do {MAX_FILE_BYTES / 1024 / 1024} MB po fajlu. HEIC nije podržan. Prva fotografija je naslovna; redosljed možete promijeniti. Fotografije se šalju kad sačuvate oglas.</p>
        <div className={styles.uploadBar}>
          <label className={`${buttonClass({ variant: 'secondary' })} ${full ? styles.disabledLabel : ''}`}>
            Dodaj fotografije
            <input ref={input} type="file" accept={ACCEPT} multiple disabled={full} className={styles.visuallyHidden} onChange={(e) => add(e.target.files)} data-testid="photo-input" />
          </label>
        </div>
        {notice && <p ref={noticeRef} role="alert" className={`${styles.notice} ${styles.noticeError}`}>{notice}</p>}
        {!hasPhotos ? (
          <p className={styles.empty}>Još nema izabranih fotografija. Oglas se bez fotografije može sačuvati samo kao nacrt.</p>
        ) : (
          <ol className={styles.photoGrid}>
            {staged.map((s, i) => (
              <li key={s.key} className={styles.photoCard} data-testid="photo-card" data-status={s.status}>
                {/* eslint-disable-next-line @next/next/no-img-element -- lokalni pregled izabranog fajla (blob URL) */}
                <img src={s.preview} alt={`Izabrana fotografija ${i + 1}`} className={styles.photoImg} />
                <p className={styles.photoLabel}>
                  {i + 1}. {i === 0 && <strong>Naslovna</strong>} <span className={form.hint}>{size(s.file.size)}</span>
                </p>
                {s.status !== 'queued' && (
                  <>
                    <progress className={styles.uploadProgress} value={Math.round(s.progress * 100)} max={100} aria-label={`Napredak: ${s.file.name}`} />
                    <p className={`${styles.uploadStatus} ${s.status === 'error' ? styles.danger : ''}`} role={s.status === 'error' ? 'alert' : undefined}>
                      {STATUS_TEXT[s.status]}{s.note ? `. ${s.note}` : ''}
                    </p>
                  </>
                )}
                {s.status !== 'done' && (
                  <div className={styles.photoActions}>
                    <button type="button" className={buttonClass({ variant: 'secondary', size: 'small' })} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Pomjeri fotografiju ${i + 1} gore`}>Gore</button>
                    <button type="button" className={buttonClass({ variant: 'secondary', size: 'small' })} disabled={i === staged.length - 1} onClick={() => move(i, 1)} aria-label={`Pomjeri fotografiju ${i + 1} dolje`}>Dolje</button>
                    <button type="button" className={buttonClass({ variant: 'secondary', size: 'small' })} onClick={() => remove(s.key)} aria-label={`Ukloni fotografiju ${i + 1}`}>
                      <span className={styles.danger}>Ukloni</span>
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </fieldset>

      <fieldset className={styles.section} disabled={busy}>
        <legend className={styles.sectionTitle}>Objava</legend>
        <div className={styles.grid}>
          <div className={form.field}>
            <span className={form.label}>Poslije čuvanja</span>
            <label className={form.checkbox}>
              <input type="checkbox" checked={publishNow && hasPhotos} disabled={!hasPhotos} onChange={(e) => setPublishNow(e.target.checked)} />
              Objavi oglas odmah
            </label>
            <p className={form.hint}>
              {hasPhotos
                ? 'Ako nije označeno, oglas se čuva kao nacrt i nije vidljiv na sajtu. Pregled prije objave: dugme „Sačuvaj i otvori pregled“.'
                : 'Objava traži najmanje jednu fotografiju. Bez nje se oglas čuva kao nacrt.'}
            </p>
          </div>
          <div className={form.field}>
            <label htmlFor="f-availability" className={form.label}>Dostupnost</label>
            <select id="f-availability" value={availability} onChange={(e) => setAvailability(e.target.value)} className={`${form.control} ${form.select}`}>
              {AVAILABILITIES.filter((a) => availabilityAllowed(transactionKey, a)).map((a) => <option key={a} value={a}>{messages.property.status[a]}</option>)}
            </select>
          </div>
          <div className={form.field}>
            <span className={form.label}>Početna stranica</span>
            <label className={form.checkbox}>
              <input type="checkbox" checked={featured && publishNow && hasPhotos} disabled={!publishNow || !hasPhotos} onChange={(e) => setFeatured(e.target.checked)} />
              Istakni na početnoj
            </label>
            <p className={form.hint}>Moguće samo za objavljen oglas; najviše {MAX_FEATURED} istaknutih odjednom.</p>
          </div>
        </div>
      </fieldset>
    </>
  );

  return (
    <PropertyForm
      action={flow}
      values={emptyValues}
      cities={cities}
      agents={agents}
      submitLabel={publishNow && hasPhotos ? 'Sačuvaj i objavi' : 'Sačuvaj nacrt'}
      extra={extra}
      busy={busy}
      onTransactionChange={setTransaction}
      secondaryActions={
        <button type="submit" name="intent" value="preview" className={buttonClass({ variant: 'secondary' })} disabled={busy}>
          Sačuvaj i otvori pregled
        </button>
      }
    />
  );
}
