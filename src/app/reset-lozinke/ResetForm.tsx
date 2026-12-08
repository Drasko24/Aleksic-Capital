'use client';

import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { NewPasswordFields } from '@/components/auth/PasswordFields';
import { useFragmentToken } from '@/components/auth/token-fragment';
import { buttonClass } from '@/components/ui/button';
import form from '@/components/ui/form.module.css';
import styles from '../prijava/LoginForm.module.css';

export function ResetForm() {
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
      const res = await fetch('/api/password/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, newPassword: String(data.get('newPassword') ?? '') }) });
      if (res.ok) return setDone(true);
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      setError(body?.message ?? (res.status === 429 ? 'Previše pokušaja. Pokušajte ponovo kasnije.' : 'Promjena nije uspjela. Pokušajte ponovo.'));
    } catch {
      setError('Veza je prekinuta. Provjerite mrežu i pokušajte ponovo.');
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className={styles.form}>
        <p role="status">Lozinka je promijenjena. Sve prethodne sesije su odjavljene.</p>
        <Link href="/prijava" className={buttonClass({ block: true })}>Prijava</Link>
      </div>
    );
  }
  if (token === undefined) return <p aria-live="polite">Učitavanje…</p>;
  if (token === null) {
    return (
      <div className={styles.form}>
        <p role="alert" className={form.error}>Link za reset nije potpun ili nije važeći. Zatražite novi.</p>
        <Link href="/zaboravljena-lozinka" className={buttonClass({ variant: 'secondary', block: true })}>Zatraži novi link</Link>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className={styles.form}>
      <NewPasswordFields invalid={Boolean(error)} />
      <p role="alert" className={form.error} hidden={!error}>{error}</p>
      <button type="submit" className={buttonClass({ block: true })} disabled={pending}>{pending ? 'Čuvanje…' : 'Postavi lozinku'}</button>
      {error && <Link href="/zaboravljena-lozinka" className={buttonClass({ variant: 'secondary', block: true })}>Zatraži novi link</Link>}
    </form>
  );
}
