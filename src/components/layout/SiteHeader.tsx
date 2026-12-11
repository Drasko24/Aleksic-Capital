"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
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
/**
 * The header turns solid and compact after 24 px of scrolling and returns to its full size only
 * below 8 px (hysteresis: no flicker around a single threshold). Two invisible sentinels at the
 * top of the page are watched with IntersectionObserver, so no scroll listener runs.
 */
const COMPACT_AFTER = 24;
const FULL_BELOW = 8;

export function SiteHeader() {
  const pathname = usePathname();
  const savedCount = useSavedIds().length;
  const [menuOpen, setMenuOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [{ scrolled, moved }, setScroll] = useState({ scrolled: false, moved: false });
  // The size-change animation is only attached for the duration of a change (never left on the elements).
  useEffect(() => {
    if (!moved) return;
    const timer = window.setTimeout(() => setScroll((prev) => ({ ...prev, moved: false })), 400);
    return () => window.clearTimeout(timer);
  }, [moved, scrolled]);
  const nearTop = useRef<HTMLDivElement>(null);
  const farTop = useRef<HTMLDivElement>(null);
  // Also correct after a reload at a scrolled position: the observers report their initial state at once.
  useEffect(() => {
    const near = nearTop.current;
    const far = farTop.current;
    if (!near || !far) return;
    let settled = false;
    const set = (next: boolean) =>
      setScroll((prev) => (prev.scrolled === next ? prev : { scrolled: next, moved: settled }));
    const pastFar = new IntersectionObserver(([entry]) => entry && !entry.isIntersecting && set(true));
    const backNear = new IntersectionObserver(([entry]) => entry && entry.isIntersecting && set(false));
    pastFar.observe(far);
    backNear.observe(near);
    // Changes after the first frames animate; the initial state never does.
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => (settled = true)));
    return () => {
      cancelAnimationFrame(raf);
      pastFar.disconnect();
      backNear.disconnect();
    };
  }, []);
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
      <div ref={nearTop} className={styles.sentinel} style={{ height: FULL_BELOW }} aria-hidden="true" />
      <div ref={farTop} className={styles.sentinel} style={{ height: COMPACT_AFTER }} aria-hidden="true" />
      <header className={styles.header} data-state={state} data-size={size} data-motion={moved ? "" : undefined}>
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
