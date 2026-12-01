'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { mainNavigation } from '@/config/navigation';
import { useSavedIds } from '@/lib/saved/store';
import styles from './ConceptMenu.module.css';

/**
 * Accessible mobile navigation (native modal <dialog>) shared by the concept
 * headers. Visual theme comes from CSS custom properties set by each concept:
 * --menu-bg, --menu-fg, --menu-font, --menu-radius.
 */
export function ConceptMenu({ buttonClassName, wordmark }: { buttonClassName?: string; wordmark: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const saved = useSavedIds().length;

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) {
      d.close();
      buttonRef.current?.focus();
    }
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={buttonClassName}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Icon name="menu" size={22} />
        <span className="visually-hidden">Otvori meni</span>
      </button>
      <dialog
        ref={dialogRef}
        className={styles.menu}
        aria-label="Glavna navigacija"
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && setOpen(false)}
      >
        <div className={styles.panel}>
          <div className={styles.top}>
            {wordmark}
            <button type="button" className={styles.close} onClick={() => setOpen(false)}>
              <Icon name="close" size={22} />
              <span className="visually-hidden">Zatvori meni</span>
            </button>
          </div>
          <nav aria-label="Glavna navigacija">
            <ul role="list" className={styles.list}>
              {mainNavigation.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className={styles.link} onClick={() => setOpen(false)}>
                    {item.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/sacuvano" className={styles.link} onClick={() => setOpen(false)}>
                  Sačuvano{saved ? ` (${saved})` : ''}
                </Link>
              </li>
            </ul>
          </nav>
          <Link href="/kontakt" className={styles.cta} onClick={() => setOpen(false)}>
            Pošaljite upit
            <Icon name="arrow-right" size={18} />
          </Link>
        </div>
      </dialog>
    </>
  );
}
