'use client';

import { useActionState } from 'react';
import { buttonClass } from '@/components/ui/button';
import form from '@/components/ui/form.module.css';
import styles from '../admin.module.css';
import tim from './tim.module.css';
import type { TeamState } from './actions';

type TeamAction = (prev: TeamState | null, formData: FormData) => Promise<TeamState>;

function Message({ state }: { state: TeamState | null }) {
  const text = state?.warning ?? state?.message;
  if (!text) return null;
  const cls = state?.warning ? styles.notice : state?.ok ? `${styles.notice} ${styles.noticeOk}` : `${styles.notice} ${styles.noticeError}`;
  return (
    <p role="status" className={cls}>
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
