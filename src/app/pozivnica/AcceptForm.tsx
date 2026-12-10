'use client';

import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { NewPasswordFields } from '@/components/auth/PasswordFields';
import { useFragmentToken } from '@/components/auth/token-fragment';
import { buttonClass } from '@/components/ui/button';
import form from '@/components/ui/form.module.css';
import styles from '../adminSs/LoginForm.module.css';

export function AcceptForm() {
  const token = useFragmentToken();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (data.get('newPassword') !== data.get('confirmPassword')) return setError('Lozinke se ne poklapaju.');
    setPending(true);
    setError(null);
    try {
      const res = await fetch('/api/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, email: String(data.get('email') ?? ''), name: String(data.get('name') ?? ''), password: String(data.get('newPassword') ?? '') }),
      });
      if (res.status === 201) return setDone(true);
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      setError(body?.message ?? (res.status === 429 ? 'Previše pokušaja. Pokušajte ponovo kasnije.' : 'Prihvatanje nije uspjelo. Pokušajte ponovo.'));
    } catch {
      setError('Veza je prekinuta. Provjerite mrežu i pokušajte ponovo.');
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className={styles.form}>
        <p role="status">Nalog je napravljen. Sada se možete prijaviti.</p>
        <Link href="/adminSs" className={buttonClass({ block: true })}>Prijava</Link>
      </div>
    );
  }
  if (token === undefined) return <p aria-live="polite">Učitavanje…</p>;
  if (token === null) {
    return <p role="alert" className={form.error}>Link za pozivnicu nije potpun. Otvorite ga ponovo iz mejla u cijelosti ili zamolite vlasnika da pozivnicu pošalje ponovo.</p>;
  }
  return (
    <form onSubmit={onSubmit} className={styles.form}>
      <div className={form.field}>
        <label htmlFor="email" className={form.label}>Email na koji je stigla pozivnica</label>
        <input id="email" name="email" type="email" autoComplete="username" required maxLength={254} className={form.control} aria-invalid={error ? true : undefined} />
      </div>
      <div className={form.field}>
        <label htmlFor="name" className={form.label}>Ime i prezime</label>
        <input id="name" name="name" type="text" autoComplete="name" required maxLength={80} className={form.control} />
      </div>
      <NewPasswordFields invalid={Boolean(error)} />
      <p role="alert" className={form.error} hidden={!error}>{error}</p>
      <button type="submit" className={buttonClass({ block: true })} disabled={pending}>{pending ? 'Slanje…' : 'Napravi nalog'}</button>
    </form>
  );
}
