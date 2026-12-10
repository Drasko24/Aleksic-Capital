'use client';

import { type FormEvent, useState } from 'react';
import { buttonClass } from '@/components/ui/button';
import form from '@/components/ui/form.module.css';
import styles from '../adminSs/LoginForm.module.css';

export function RequestResetForm() {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setMessage(null);
    try {
      const res = await fetch('/api/password/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: String(data.get('email') ?? '') }) });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      setMessage({ ok: res.ok, text: body?.message ?? (res.ok ? 'Ako nalog postoji, poslali smo link.' : 'Zahtjev nije uspio. Pokušajte ponovo.') });
    } catch {
      setMessage({ ok: false, text: 'Veza je prekinuta. Provjerite mrežu i pokušajte ponovo.' });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={styles.form}>
      <div className={form.field}>
        <label htmlFor="email" className={form.label}>Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required maxLength={254} className={form.control} />
      </div>
      <p role={message?.ok ? 'status' : 'alert'} className={message?.ok ? undefined : form.error} hidden={!message}>{message?.text}</p>
      <button type="submit" className={buttonClass({ block: true })} disabled={pending}>{pending ? 'Slanje…' : 'Pošalji link'}</button>
    </form>
  );
}
