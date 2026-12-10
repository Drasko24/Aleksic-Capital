"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { mainNavigation, isActivePath } from "@/config/navigation";
import { messages } from "@/i18n";
import { useSavedIds } from "@/lib/saved/store";
import { buttonClass } from "../ui/button";
import { Icon } from "../ui/Icon";
import { ThemeToggle } from "./ThemeToggle";
import { Wordmark } from "./Wordmark";
import styles from "./SiteHeader.module.css";

/** Pages whose first section is a full-viewport photograph the header overlays. */
const OVERLAY_PATHS = new Set(["/"]);
/** The header turns solid as soon as scrolling starts (reference behaviour). */
const SCROLL_THRESHOLD = 8;

function subscribeToScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  window.addEventListener("resize", onChange);
  return () => {
    window.removeEventListener("scroll", onChange);
    window.removeEventListener("resize", onChange);
  };
}
const isScrolled = () => window.scrollY > SCROLL_THRESHOLD;
const isScrolledOnServer = () => false;

export function SiteHeader() {
  const pathname = usePathname();
  const savedCount = useSavedIds().length;
  const [menuOpen, setMenuOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  // Also correct after a reload at a scrolled position (scroll restoration fires a scroll event).
  const scrolled = useSyncExternalStore(
    subscribeToScroll,
    isScrolled,
    isScrolledOnServer,
  );
  const overlay = OVERLAY_PATHS.has(pathname);
  const state = overlay && !scrolled ? "transparent" : "solid";
  const size = scrolled ? "compact" : "full";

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

  const savedLabel = `${messages.nav.saved}${savedCount ? ` (${savedCount})` : ""}`;

  return (
    <>
      {/* The header is always fixed so that shrinking it never moves the page; this spacer
          reserves its full height on pages without a photograph underneath. */}
      {!overlay && <div className={styles.spacer} aria-hidden="true" />}
      <header className={styles.header} data-state={state} data-size={size}>
        <div className={styles.inner}>
          <Link
            href="/"
            className={styles.brand}
            aria-label="Aleksić Capital — naslovna"
          >
            <Wordmark tone="inherit" />
          </Link>

          {/* Desktop: the same destinations as the menu, as outlined tabs (hidden below 1024px). */}
          <nav className={styles.tabs} aria-label={messages.nav.mainNavigation}>
            <ul role="list" className={styles.tabList}>
              {mainNavigation
                .filter((item) => item.href !== "/kontakt")
                .map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={styles.tab}
                      aria-current={
                        isActivePath(pathname, item.href) ? "page" : undefined
                      }
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              <li>
                <Link
                  href="/sacuvano"
                  className={styles.tab}
                  aria-current={pathname === "/sacuvano" ? "page" : undefined}
                >
                  <Icon name="heart" size={14} filled={savedCount > 0} />
                  {savedLabel}
                </Link>
              </li>
            </ul>
          </nav>

          <div className={styles.actions}>
            <Link
              href="/kontakt"
              className={styles.contact}
              aria-current={pathname === "/kontakt" ? "page" : undefined}
            >
              {messages.nav.contact}
              <Icon
                name="arrow-right"
                size={14}
                className={styles.contactArrow}
              />
            </Link>
            <ThemeToggle />
            <button
              ref={menuButtonRef}
              type="button"
              className={styles.menuButton}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <span className={styles.burger} aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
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
              <button
                type="button"
                className={styles.menuClose}
                onClick={() => setMenuOpen(false)}
              >
                <Icon name="close" size={24} />
                <span className="visually-hidden">
                  {messages.nav.closeMenu}
                </span>
              </button>
            </div>
            <nav aria-label={messages.nav.mainNavigation}>
              <ul role="list" className={styles.menuList}>
                {mainNavigation.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={styles.menuLink}
                      aria-current={
                        isActivePath(pathname, item.href) ? "page" : undefined
                      }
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
                    aria-current={pathname === "/sacuvano" ? "page" : undefined}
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
              className={buttonClass({
                block: true,
                className: styles.menuCta,
              })}
              onClick={() => setMenuOpen(false)}
            >
              {messages.nav.contactAction}
              <Icon name="arrow-right" size={18} />
            </Link>
          </div>
        </dialog>
      </header>
    </>
  );
}
