'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { buttonClass } from '@/components/ui/button';
import form from '@/components/ui/form.module.css';
import { deletePhotoAction, reorderPhotosAction, setCoverAction } from '@/app/admin/nekretnine/photo-actions';
import styles from '@/app/admin/admin.module.css';
import { useRevealOnChange } from './reveal';
import { ACCEPT, MAX_FILE_BYTES, MAX_PHOTOS, newUploadId, sendFile, uploadWithRetry, validateFile } from './upload-client';

export interface PhotoItem {
  id: string;
  thumb: string;
  alt: string;
  width: number;
  height: number;
}

interface UploadItem {
  key: string;
  uploadId: string;
  file: File;
  status: 'queued' | 'uploading' | 'processing' | 'done' | 'error';
  progress: number; // 0..1
  note?: string;
  retryable?: boolean;
}

const size = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const STATUS_TEXT: Record<UploadItem['status'], string> = { queued: 'Čeka na slanje', uploading: 'Šalje se', processing: 'Obrada na serveru', done: 'Gotovo', error: 'Greška' };

export function PhotoManager({ propertyId, photos, published }: { propertyId: string; photos: PhotoItem[]; published: boolean }) {
  const router = useRouter();
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [toDelete, setToDelete] = useState<PhotoItem | null>(null);
  const messageRef = useRevealOnChange(message);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const running = useRef(false);
  const queue = useRef<string[]>([]);
  const items = useRef<Map<string, UploadItem>>(new Map());

  const patch = useCallback((key: string, change: Partial<UploadItem>) => {
    const next = { ...items.current.get(key)!, ...change };
    items.current.set(key, next);
    setUploads((list) => list.map((u) => (u.key === key ? next : u)));
  }, []);

  const pump = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      for (let key = queue.current.shift(); key; key = queue.current.shift()) {
        const u = items.current.get(key);
        if (!u || u.status === 'done') continue;
        patch(key, { status: 'uploading', progress: 0, note: undefined });
        const outcome = await uploadWithRetry(
          () =>
            sendFile(propertyId, u.uploadId, u.file, (loaded, total) => {
              const p = total ? loaded / total : 0;
              patch(key, { progress: p, status: p >= 1 ? 'processing' : 'uploading' });
            }),
          { onRetry: (reason, n) => patch(key, { status: 'uploading', note: reason === 'busy' ? `Server je zauzet, ponavljam (pokušaj ${n + 1})…` : `Veza je prekinuta, ponavljam (pokušaj ${n + 1})…` }) },
        );
        if (outcome.ok) {
          patch(key, { status: 'done', progress: 1, note: outcome.warning ?? (outcome.duplicate ? 'Već je poslano.' : undefined) });
          router.refresh();
        } else patch(key, { status: 'error', note: outcome.message, retryable: outcome.retryable });
      }
    } finally {
      running.current = false;
    }
  }, [patch, propertyId, router]);

  const add = (files: FileList | null) => {
    if (!files?.length) return;
    const active = [...items.current.values()].filter((u) => u.status !== 'error' && u.status !== 'done').length;
    let room = MAX_PHOTOS - photos.length - active;
    const added: UploadItem[] = [];
    for (const file of Array.from(files)) {
      const uploadId = newUploadId();
      const key = uploadId;
      let error = validateFile(file);
      if (!error) {
        if (room <= 0) error = `Oglas može imati najviše ${MAX_PHOTOS} fotografija.`;
        else room -= 1;
      }
      added.push({ key, uploadId, file, status: error ? 'error' : 'queued', progress: 0, note: error ?? undefined, retryable: false });
    }
    for (const u of added) {
      items.current.set(u.key, u);
      if (u.status === 'queued') queue.current.push(u.key);
    }
    setUploads((list) => [...list, ...added]);
    if (input.current) input.current.value = ''; // isti fajl se može ponovo izabrati
    void pump();
  };

  const retry = (key: string) => {
    patch(key, { status: 'queued', progress: 0, note: undefined });
    queue.current.push(key);
    void pump();
  };
  const dismiss = (key: string) => {
    items.current.delete(key);
    setUploads((list) => list.filter((u) => u.key !== key));
  };

  useEffect(() => {
    const d = dialog.current;
    if (d && toDelete && !d.open) d.showModal();
  }, [toDelete]);

  const run = (work: () => Promise<{ ok: boolean; message?: string; warning?: string }>) =>
    startTransition(async () => {
      const r = await work();
      setMessage({ ok: r.ok, text: [r.message, r.warning].filter(Boolean).join(' ') });
      if (r.ok) router.refresh();
    });

  const move = (index: number, delta: -1 | 1) => {
    const ids = photos.map((p) => p.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + delta, 0, moved!);
    run(() => reorderPhotosAction(propertyId, ids));
  };

  const lastLocked = published && photos.length <= 1;
  const full = photos.length >= MAX_PHOTOS;

  return (
    <section className={styles.section} aria-labelledby="fotografije-naslov" id="fotografije">
      <h2 id="fotografije-naslov" className={styles.sectionTitle}>Fotografije ({photos.length} od {MAX_PHOTOS})</h2>
      <p className={form.hint}>JPEG, PNG ili WebP, do {MAX_FILE_BYTES / 1024 / 1024} MB po fajlu. HEIC nije podržan. Prva fotografija je naslovna.</p>

      <div className={styles.uploadBar}>
        <label className={`${buttonClass({ variant: 'secondary' })} ${full ? styles.disabledLabel : ''}`}>
          Dodaj fotografije
          <input ref={input} type="file" accept={ACCEPT} multiple disabled={full} className={styles.visuallyHidden} onChange={(e) => add(e.target.files)} data-testid="photo-input" />
        </label>
        {full && <span className={form.hint}>Dostignut je najveći broj fotografija.</span>}
      </div>

      {uploads.length > 0 && (
        <ul className={styles.uploadList} aria-label="Slanje fotografija">
          {uploads.map((u) => (
            <li key={u.key} className={styles.uploadItem} data-status={u.status}>
              <div className={styles.uploadName}>
                <span>{u.file.name}</span> <span className={form.hint}>{size(u.file.size)}</span>
              </div>
              <progress className={styles.uploadProgress} value={Math.round(u.progress * 100)} max={100} aria-label={`Napredak: ${u.file.name}`} />
              <p className={`${styles.uploadStatus} ${u.status === 'error' ? styles.danger : ''}`} role={u.status === 'error' ? 'alert' : undefined}>
                {STATUS_TEXT[u.status]}
                {u.status === 'uploading' && u.progress > 0 ? ` ${Math.round(u.progress * 100)}%` : ''}
                {u.note ? `. ${u.note}` : ''}
              </p>
              <div className={styles.uploadActions}>
                {u.status === 'error' && u.retryable && <button type="button" className={buttonClass({ variant: 'secondary', size: 'small' })} onClick={() => retry(u.key)}>Ponovi</button>}
                {(u.status === 'error' || u.status === 'done') && <button type="button" className={buttonClass({ variant: 'secondary', size: 'small' })} onClick={() => dismiss(u.key)}>Ukloni iz spiska</button>}
              </div>
            </li>
          ))}
        </ul>
      )}

      {message && (
        <p ref={messageRef} role={message.ok ? 'status' : 'alert'} className={`${styles.notice} ${message.ok ? styles.noticeOk : styles.noticeError}`}>
          {message.text}
        </p>
      )}

      {photos.length === 0 ? (
        <p className={styles.empty}>Još nema fotografija.</p>
      ) : (
        <ol className={styles.photoGrid}>
          {photos.map((p, i) => (
            <li key={p.id} className={styles.photoCard} data-testid="photo-card">
              {/* eslint-disable-next-line @next/next/no-img-element -- admin pregled, varijanta je već optimizovana WebP */}
              <img src={p.thumb} alt={p.alt} width={p.width} height={p.height} className={styles.photoImg} loading="lazy" />
              <p className={styles.photoLabel}>
                {i + 1}. {i === 0 && <strong>Naslovna</strong>}
              </p>
              <div className={styles.photoActions}>
                <button type="button" className={buttonClass({ variant: 'secondary', size: 'small' })} disabled={pending || i === 0} onClick={() => move(i, -1)} aria-label={`Pomjeri fotografiju ${i + 1} gore`}>Gore</button>
                <button type="button" className={buttonClass({ variant: 'secondary', size: 'small' })} disabled={pending || i === photos.length - 1} onClick={() => move(i, 1)} aria-label={`Pomjeri fotografiju ${i + 1} dolje`}>Dolje</button>
                {i > 0 && (
                  <button type="button" className={buttonClass({ variant: 'secondary', size: 'small' })} disabled={pending} onClick={() => run(() => setCoverAction(propertyId, p.id))} aria-label={`Postavi fotografiju ${i + 1} za naslovnu`}>Naslovna</button>
                )}
                <button type="button" className={buttonClass({ variant: 'secondary', size: 'small' })} disabled={pending || lastLocked} onClick={() => setToDelete(p)} aria-label={`Obriši fotografiju ${i + 1}`}>
                  <span className={lastLocked ? undefined : styles.danger}>Obriši</span>
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
      {lastLocked && <p className={form.hint}>Objavljen oglas mora imati najmanje jednu fotografiju. Dodajte drugu prije brisanja ove ili arhivirajte oglas.</p>}

      <dialog ref={dialog} className={styles.dialog} aria-labelledby="foto-brisanje-naslov" onClose={() => setToDelete(null)}>
        <h2 id="foto-brisanje-naslov" className={styles.sectionTitle}>Obrisati fotografiju?</h2>
        <p>Fotografija će biti trajno uklonjena iz oglasa.</p>
        <div className={styles.dialogActions}>
          <button
            type="button"
            className={buttonClass()}
            disabled={pending}
            onClick={() => {
              const target = toDelete;
              dialog.current?.close();
              if (target) run(() => deletePhotoAction(propertyId, target.id));
            }}
          >
            Obriši
          </button>
          <button type="button" className={buttonClass({ variant: 'secondary' })} onClick={() => dialog.current?.close()} autoFocus>Odustani</button>
        </div>
      </dialog>
    </section>
  );
}
