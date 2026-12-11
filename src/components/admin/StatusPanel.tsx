'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useRef, startTransition, type ReactNode } from 'react';
import { buttonClass } from '@/components/ui/button';
import form from '@/components/ui/form.module.css';
import { AVAILABILITIES, MAX_FEATURED, availabilityAllowed, type Publication } from '@/lib/admin/property-input';
import { messages } from '@/i18n';
import type { ActionState } from '@/lib/server/admin-mutation';
import { archivePropertyAction, deletePropertyAction, publishPropertyAction, setAvailabilityAction, setFeaturedAction } from '@/app/admin/nekretnine/actions';
import styles from '@/app/admin/admin.module.css';
import { useRevealOnChange } from './reveal';

interface Props {
  id: string;
  publication: Publication;
  availability: (typeof AVAILABILITIES)[number];
  transaction: 'sale' | 'rent';
  featured: boolean;
  featuredCount: number;
  /** Razlozi zbog kojih je objava zaključana (prazno = može). Server ih ponovo provjerava u Actionu. */
  blockers: string[];
}

const PUBLICATION_LABEL: Record<Publication, string> = { draft: 'Nacrt', published: 'Objavljeno', archived: 'Arhivirano' };

type Run = (prev: ActionState | null, data: FormData) => Promise<ActionState>;

function useServerForm(action: Run) {
  const router = useRouter();
  const [state, run, pending] = useActionState(action, null);
  useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);
  const submit = (data: FormData) => startTransition(() => run(data));
  return { state, pending, submit };
}

function Feedback({ state }: { state: ActionState | null }): ReactNode {
  const ref = useRevealOnChange(state);
  if (!state) return null;
  const message = state.message && (state.warning ? `${state.message} ${state.warning}` : state.message);
  if (!message) return null;
  return (
    <p ref={ref} role={state.ok ? 'status' : 'alert'} className={`${styles.notice} ${state.ok ? (state.warning ? '' : styles.noticeOk) : styles.noticeError}`}>
      {message}
    </p>
  );
}

function PublicationBlock({ id, publication, blockers }: Pick<Props, 'id' | 'publication' | 'blockers'>) {
  const publish = useServerForm(publishPropertyAction.bind(null, id));
  const archive = useServerForm(archivePropertyAction.bind(null, id));
  const locked = blockers.length > 0;
  return (
    <div className={styles.panelBlock}>
      <h2 className={styles.panelTitle}>Objava</h2>
      <p><span className={`${styles.tag} ${publication === 'published' ? styles.tagPublished : publication === 'draft' ? styles.tagDraft : styles.tagArchived}`}>{PUBLICATION_LABEL[publication]}</span></p>
      {publication !== 'published' && (
        <>
          <button type="button" className={buttonClass()} disabled={locked || publish.pending} aria-describedby={locked ? 'objava-uslovi' : undefined} onClick={() => publish.submit(new FormData())}>
            {publication === 'archived' ? 'Objavi ponovo' : 'Objavi'}
          </button>
          {locked && (
            <div id="objava-uslovi">
              <p className={form.hint}>Objava je zaključana dok nisu ispunjeni uslovi:</p>
              <ul className={styles.blockers}>{blockers.map((b) => <li key={b}>{b}</li>)}</ul>
            </div>
          )}
          <Feedback state={publish.state} />
        </>
      )}
      {publication === 'published' && (
        <>
          <button type="button" className={buttonClass({ variant: 'secondary' })} disabled={archive.pending} onClick={() => archive.submit(new FormData())}>
            Arhiviraj
          </button>
          <p className={form.hint}>Arhiviran oglas nestaje sa sajta; može se ponovo objaviti.</p>
          <Feedback state={archive.state} />
        </>
      )}
    </div>
  );
}

function AvailabilityBlock({ id, availability, transaction }: Pick<Props, 'id' | 'availability' | 'transaction'>) {
  const { state, pending, submit } = useServerForm(setAvailabilityAction.bind(null, id));
  return (
    <form
      className={styles.panelBlock}
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <h2 className={styles.panelTitle}>Dostupnost</h2>
      <div className={styles.inline}>
        <div className={form.field}>
          <label htmlFor="availability" className={form.label}>Stanje</label>
          <select id="availability" name="availability" defaultValue={availability} className={`${form.control} ${form.select}`}>
            {AVAILABILITIES.filter((a) => availabilityAllowed(transaction, a)).map((a) => <option key={a} value={a}>{messages.property.status[a]}</option>)}
          </select>
        </div>
        <button type="submit" className={buttonClass({ variant: 'secondary' })} disabled={pending}>Sačuvaj</button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

function FeaturedBlock({ id, publication, featured, featuredCount }: Pick<Props, 'id' | 'publication' | 'featured' | 'featuredCount'>) {
  const { state, pending, submit } = useServerForm(setFeaturedAction.bind(null, id));
  const full = !featured && featuredCount >= MAX_FEATURED;
  const unavailable = publication !== 'published';
  const send = (value: boolean) => {
    const data = new FormData();
    data.set('featured', String(value));
    submit(data);
  };
  return (
    <div className={styles.panelBlock}>
      <h2 className={styles.panelTitle}>Istaknuto na početnoj</h2>
      <p className={form.hint}>Istaknuto je {featuredCount} od {MAX_FEATURED}.</p>
      <button type="button" className={buttonClass({ variant: 'secondary' })} disabled={pending || full || unavailable} onClick={() => send(!featured)}>
        {featured ? 'Ukloni isticanje' : 'Istakni'}
      </button>
      {unavailable && <p className={form.hint}>Istaknuti mogu biti samo objavljeni oglasi.</p>}
      {full && !unavailable && <p className={form.hint}>Dostignut je najveći broj istaknutih. Najprije uklonite jedan.</p>}
      <Feedback state={state} />
    </div>
  );
}

function DeleteBlock({ id }: { id: string }) {
  const { state, pending, submit } = useServerForm(deletePropertyAction.bind(null, id));
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <div className={styles.panelBlock}>
      <h2 className={styles.panelTitle}>Brisanje</h2>
      <p className={form.hint}>Trajno se brišu samo nacrti. Radnja se ne može poništiti.</p>
      <button type="button" className={buttonClass({ variant: 'secondary' })} onClick={() => dialog.current?.showModal()}>
        <span className={styles.danger}>Obriši nacrt…</span>
      </button>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby="brisanje-naslov">
        <h2 id="brisanje-naslov" className={styles.sectionTitle}>Obrisati nacrt?</h2>
        <p>Nacrt i njegovi podaci biće trajno obrisani.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData();
            data.set('confirm', 'obrisi');
            submit(data);
          }}
        >
          <div className={styles.dialogActions}>
            <button type="submit" className={buttonClass()} disabled={pending}>Obriši trajno</button>
            <button type="button" className={buttonClass({ variant: 'secondary' })} onClick={() => dialog.current?.close()} autoFocus>Odustani</button>
          </div>
        </form>
        <Feedback state={state} />
      </dialog>
    </div>
  );
}

export function StatusPanel(props: Props) {
  return (
    <aside id="status" className={styles.panel} aria-label="Status oglasa">
      <PublicationBlock id={props.id} publication={props.publication} blockers={props.blockers} />
      <AvailabilityBlock id={props.id} availability={props.availability} transaction={props.transaction} />
      <FeaturedBlock id={props.id} publication={props.publication} featured={props.featured} featuredCount={props.featuredCount} />
      <div className={styles.panelBlock}>
        <h2 className={styles.panelTitle}>Pregled</h2>
        <Link href={`/admin/nekretnine/${props.id}/pregled`} className={buttonClass({ variant: 'secondary' })}>Pregled prije objave</Link>
      </div>
      {props.publication === 'draft' && <DeleteBlock id={props.id} />}
    </aside>
  );
}
