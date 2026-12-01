'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { mainNavigation, isActivePath } from '@/config/navigation';
import { messages } from '@/i18n';
import { useSavedIds } from '@/lib/saved/store';
import { buttonClass } from '../ui/button';
import { Icon } from '../ui/Icon';
import { Wordmark } from './Wordmark';
import styles from './SiteHeader.module.css';

export function SiteHeader() {
  const pathname = usePathname();
  const savedCount = useSavedIds().length;
  const [menuOpen, setMenuOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // Close the menu whenever the route changes ("adjust state on prop change" pattern).
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setMenuOpen(false);
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (menuOpen && !dialog.open) dialog.showModal();
    if (!menuOpen && dialog.open) {
      dialog.close();
      menuButtonRef.current?.focus();
    }
  }, [menuOpen]);

  const savedLabel = `${messages.nav.saved}${savedCount ? ` (${savedCount})` : ''}`;

  return (
    <header className={styles.header}>
      <div className={`container ${styles.inner}`}>
        <Link href="/" className={styles.brand} aria-label="Aleksić Capital — naslovna">
          <Wordmark />
        </Link>

        <nav aria-label={messages.nav.mainNavigation} className={styles.desktopNav}>
          <ul role="list" className={styles.navList}>
            {mainNavigation.map((item) => {
              const active = isActivePath(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link href={item.href} className={styles.navLink} aria-current={active ? 'page' : undefined}>
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className={styles.actions}>
          <Link
            href="/sacuvano"
            className={styles.savedLink}
            aria-label={savedLabel}
            aria-current={pathname === '/sacuvano' ? 'page' : undefined}
          >
            <Icon name="heart" size={20} filled={savedCount > 0} />
            <span className={styles.savedText} aria-hidden="true">
              {messages.nav.saved}
            </span>
            {savedCount > 0 && (
              <span className={`${styles.badge} tabular`} aria-hidden="true">
                {savedCount}
              </span>
            )}
          </Link>
          <Link href="/kontakt" className={buttonClass({ size: 'small', className: styles.contactButton })}>
            {messages.nav.contactAction}
          </Link>
          <button
            ref={menuButtonRef}
            type="button"
            className={styles.menuButton}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <Icon name="menu" size={24} />
            <span className="visually-hidden">{messages.nav.openMenu}</span>
          </button>
        </div>
      </div>

      <dialog
        ref={dialogRef}
        className={styles.menu}
        aria-label={messages.nav.mainNavigation}
        onClose={() => setMenuOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setMenuOpen(false);
        }}
      >
        <div className={styles.menuPanel}>
          <div className={styles.menuTop}>
            <Wordmark />
            <button type="button" className={styles.menuClose} onClick={() => setMenuOpen(false)}>
              <Icon name="close" size={24} />
              <span className="visually-hidden">{messages.nav.closeMenu}</span>
            </button>
          </div>
          <nav aria-label={messages.nav.mainNavigation}>
            <ul role="list" className={styles.menuList}>
              {mainNavigation.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={styles.menuLink}
                    aria-current={isActivePath(pathname, item.href) ? 'page' : undefined}
                    onClick={() => setMenuOpen(false)}
                  >
                    {item.label}
                    <Icon name="arrow-right" size={20} />
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  href="/sacuvano"
                  className={styles.menuLink}
                  aria-current={pathname === '/sacuvano' ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  {savedLabel}
                  <Icon name="heart" size={20} filled={savedCount > 0} />
                </Link>
              </li>
            </ul>
          </nav>
          <Link
            href="/kontakt"
            className={buttonClass({ block: true, className: styles.menuCta })}
            onClick={() => setMenuOpen(false)}
          >
            {messages.nav.contactAction}
            <Icon name="arrow-right" size={18} />
          </Link>
        </div>
      </dialog>
    </header>
  );
}
