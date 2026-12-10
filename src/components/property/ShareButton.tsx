'use client';

import { useState } from 'react';
import { Icon } from '../ui/Icon';
import styles from './SaveButton.module.css';

/** Uses the native share sheet where available, otherwise copies the link. */
export function ShareButton({ title }: { title: string }) {
  const [message, setMessage] = useState('');

  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if ((error as DOMException).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setMessage('Link je kopiran');
    } catch {
      setMessage('Kopirajte link iz adresne trake');
    }
    window.setTimeout(() => setMessage(''), 3000);
  }

  return (
    <>
      <button type="button" className={`${styles.button} ${styles.labeled}`} onClick={share}>
        <Icon name="share" size={20} />
        <span>{message || 'Podijeli'}</span>
      </button>
      <span className="visually-hidden" role="status" aria-live="polite">
        {message}
      </span>
    </>
  );
}
