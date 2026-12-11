'use client';

import { useActionState, useState } from 'react';
import { buttonClass } from '@/components/ui/button';
import form from '@/components/ui/form.module.css';
import styles from '../admin.module.css';
import tim from './tim.module.css';
import type { TeamState } from './actions';
import { useRevealOnChange } from '@/components/admin/reveal';

type TeamAction = (prev: TeamState | null, formData: FormData) => Promise<TeamState>;

function Message({ state }: { state: TeamState | null }) {
  const text = state?.warning ?? state?.message;
  const ref = useRevealOnChange(state);
  if (!text) return null;
  const cls = state?.warning ? styles.notice : state?.ok ? `${styles.notice} ${styles.noticeOk}` : `${styles.notice} ${styles.noticeError}`;
  return (
    <p ref={ref} role="status" className={cls}>
      {text}
    </p>
  );
}

export function InviteForm({ action }: { action: TeamAction }) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form action={run} className={tim.controls} aria-label="Nova pozivnica">
      <div className={form.field}>
        <label htmlFor="invite-email" className={form.label}>Email</label>
        <input id="invite-email" name="email" type="email" required maxLength={254} autoComplete="off" className={form.control} />
      </div>
      <div className={form.field}>
        <label htmlFor="invite-role" className={form.label}>Uloga</label>
        <select id="invite-role" name="role" defaultValue="admin" className={`${form.control} ${form.select}`}>
          <option value="admin">Administrator</option>
          <option value="owner">Vlasnik</option>
        </select>
      </div>
      <button type="submit" className={buttonClass()} disabled={pending}>{pending ? 'Slanje…' : 'Pošalji pozivnicu'}</button>
      {(state?.message || state?.warning) && (
        <div className={tim.message}>
          <Message state={state} />
        </div>
      )}
    </form>
  );
}

/** Trajno brisanje u dva koraka: „Obriši“ otvara potvrdu sa imenom naloga, tek „Da, obriši trajno“ šalje radnju. */
export function DeleteButton({ action, id, name }: { action: TeamAction; id: string; name: string }) {
  const [state, run, pending] = useActionState(action, null);
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <div>
        <button type="button" className={`${buttonClass({ variant: 'secondary', size: 'small' })} ${styles.danger}`} aria-label={`Obriši nalog trajno: ${name}`} onClick={() => setConfirming(true)}>
          Obriši
        </button>
        <Message state={state} />
      </div>
    );
  }
  return (
    <form action={run} role="group" aria-label={`Potvrda brisanja naloga: ${name}`}>
      <input type="hidden" name="id" value={id} />
      <p role="alert" className={tim.message}>Nalog „{name}“ biće trajno obrisan i ne može se vratiti.</p>
      <button type="submit" autoFocus className={`${buttonClass({ variant: 'secondary', size: 'small' })} ${styles.danger}`} disabled={pending}>
        {pending ? 'Brisanje…' : 'Da, obriši trajno'}
      </button>
      <button type="button" className={buttonClass({ variant: 'secondary', size: 'small' })} disabled={pending} onClick={() => setConfirming(false)}>
        Odustani
      </button>
      <Message state={state} />
    </form>
  );
}

/** Jedno dugme sa skrivenim id-em (npr. „Pošalji ponovo“, „Povuci“, „Deaktiviraj“). */
export function RowButton({ action, id, label, ariaLabel, danger }: { action: TeamAction; id: string; label: string; ariaLabel: string; danger?: boolean }) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form action={run}>
      <input type="hidden" name="id" value={id} />
      <button type="submit" className={`${buttonClass({ variant: 'secondary', size: 'small' })} ${danger ? styles.danger : ''}`} disabled={pending} aria-label={ariaLabel}>
        {pending ? 'Molim sačekajte…' : label}
      </button>
      <Message state={state} />
    </form>
  );
}

export function RoleForm({ action, id, role, name }: { action: TeamAction; id: string; role: string; name: string }) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form action={run} className={tim.controls}>
      <input type="hidden" name="id" value={id} />
      <div className={form.field}>
        <label htmlFor={`role-${id}`} className={form.label}>Uloga: {name}</label>
        <select id={`role-${id}`} name="role" defaultValue={role} className={`${form.control} ${form.select}`}>
          <option value="admin">Administrator</option>
          <option value="owner">Vlasnik</option>
        </select>
      </div>
      <button type="submit" className={buttonClass({ variant: 'secondary', size: 'small' })} disabled={pending}>Sačuvaj ulogu</button>
      {(state?.message || state?.warning) && (
        <div className={tim.message}>
          <Message state={state} />
        </div>
      )}
    </form>
  );
}

/** Prikazano ime člana: razlikuje istoimene vlasnike (npr. „Ivan Aleksić (kum)“ i „Ivan Aleksić (bradonja)“). */
export function NameForm({ action, id, name }: { action: TeamAction; id: string; name: string }) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form action={run} className={tim.controls}>
      <input type="hidden" name="id" value={id} />
      <div className={form.field}>
        <label htmlFor={`name-${id}`} className={form.label}>Prikazano ime</label>
        <input id={`name-${id}`} name="name" type="text" required maxLength={80} defaultValue={name} autoComplete="off" className={form.control} />
        <p className={form.hint}>Prikazuje se u zaglavlju, listi tima, auditu i mejlu pozivnice. Istoimenim članovima dodajte oznaku, npr. „Ivan Aleksić (kum)“.</p>
      </div>
      <button type="submit" className={buttonClass({ variant: 'secondary', size: 'small' })} disabled={pending}>Sačuvaj ime</button>
      {(state?.message || state?.warning) && (
        <div className={tim.message}>
          <Message state={state} />
        </div>
      )}
    </form>
  );
}
