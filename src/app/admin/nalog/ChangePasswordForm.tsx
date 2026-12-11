'use client';

import { type FormEvent, useState } from 'react';
import { NewPasswordFields } from '@/components/auth/PasswordFields';
import { buttonClass } from '@/components/ui/button';
import form from '@/components/ui/form.module.css';
import { useRevealOnChange } from '@/components/admin/reveal';
import styles from '../../adminSs/LoginForm.module.css';

export function ChangePasswordForm() {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const messageRef = useRevealOnChange(message);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const el = event.currentTarget;
    const data = new FormData(el);
    if (data.get('newPassword') !== data.get('confirmPassword')) return setMessage({ ok: false, text: 'Lozinke se ne poklapaju.' });
    setPending(true);
    setMessage(null);
    try {
      // Better Auth endpoint: HIBP, rate limit i opoziv svih sesija su u njegovim hookovima; odgovor izdaje novu sesiju.
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: String(data.get('currentPassword') ?? ''), newPassword: String(data.get('newPassword') ?? '') }),
      });
      if (res.ok) {
        el.reset();
        return setMessage({ ok: true, text: 'Lozinka je promijenjena. Sve ostale sesije su odjavljene.' });
      }
      const body = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
      if (res.status === 429) setMessage({ ok: false, text: 'Previše pokušaja. Pokušajte ponovo kasnije.' });
      else if (body?.code === 'INVALID_PASSWORD') setMessage({ ok: false, text: 'Trenutna lozinka nije ispravna.' });
      else setMessage({ ok: false, text: body?.code?.startsWith('PASSWORD_') && body.message ? body.message : 'Promjena lozinke nije uspjela. Pokušajte ponovo.' });
    } catch {
      setMessage({ ok: false, text: 'Veza je prekinuta. Provjerite mrežu i pokušajte ponovo.' });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={styles.form} aria-label="Promjena lozinke">
      <div className={form.field}>
        <label htmlFor="currentPassword" className={form.label}>Trenutna lozinka</label>
        <input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required className={form.control} />
      </div>
      <NewPasswordFields invalid={message?.ok === false} />
      <p ref={messageRef} role={message?.ok ? 'status' : 'alert'} className={message?.ok ? undefined : form.error} hidden={!message}>{message?.text}</p>
      <button type="submit" className={buttonClass({ block: true })} disabled={pending}>{pending ? 'Čuvanje…' : 'Promijeni lozinku'}</button>
    </form>
  );
}
