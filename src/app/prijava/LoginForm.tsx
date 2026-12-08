'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { buttonClass } from '@/components/ui/button';
import form from '@/components/ui/form.module.css';
import styles from './LoginForm.module.css';

const MESSAGES: Record<number, string> = {
  401: 'Neispravan email ili lozinka.',
  403: 'Prijava nije moguća za ovaj nalog.',
  429: 'Previše pokušaja. Pokušajte ponovo za nekoliko minuta.',
};

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: String(data.get('email') ?? ''), password: String(data.get('password') ?? '') }),
      });
      if (res.ok) {
        router.replace(next);
        router.refresh();
        return;
      }
      setError(MESSAGES[res.status] ?? 'Prijava trenutno nije moguća. Pokušajte ponovo.');
    } catch {
      setError('Nema veze sa serverom. Provjerite internet i pokušajte ponovo.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={styles.form} noValidate={false}>
      <div className={form.field}>
        <label htmlFor="email" className={form.label}>Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required className={form.control} aria-invalid={error ? true : undefined} />
      </div>
      <div className={form.field}>
        <label htmlFor="password" className={form.label}>Lozinka</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className={form.control} aria-invalid={error ? true : undefined} />
      </div>
      <p role="alert" className={form.error} hidden={!error}>{error}</p>
      <button type="submit" className={buttonClass({ block: true })} disabled={pending}>
        {pending ? 'Prijava…' : 'Prijavi se'}
      </button>
      <Link href="/zaboravljena-lozinka" className={form.hint}>Zaboravili ste lozinku?</Link>
    </form>
  );
}
