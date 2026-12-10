import type { Metadata } from 'next';
import styles from '../simple-page.module.css';
import { RequestResetForm } from './RequestResetForm';

export const metadata: Metadata = { title: 'Zaboravljena lozinka', robots: { index: false, follow: false } };

export default function ForgotPasswordPage() {
  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Zaboravljena lozinka</h1>
        <p className={styles.intro}>Unesite email naloga. Ako nalog postoji, poslaćemo link za novu lozinku.</p>
      </header>
      <RequestResetForm />
    </div>
  );
}
