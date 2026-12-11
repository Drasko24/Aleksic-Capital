'use client';

import { useEffect, useRef } from 'react';
import type { HeroPictureData } from '@/data/images/hero';
import { heroPictureHtml } from './heroMarkup';
import styles from './Hero.module.css';

type Theme = 'day' | 'night';

/**
 * Hero photographs for both themes, loading only what is needed.
 *
 * - The default (day) photograph is plain <picture> markup in the server HTML, so the browser's
 *   preload scanner finds it immediately; it is `fetchpriority="high"` and never lazy. The browser
 *   still picks orientation and AVIF/WebP natively. The page stays fully static (no cookies, no
 *   dynamic rendering) and needs no inline script for it, so it works with the CSP unchanged.
 * - The night layer holds a tiny inline script that runs during parsing, reads <html data-theme>
 *   (already set by THEME_INIT_SCRIPT in <head>) and inserts the night <picture> only for a
 *   returning Night visitor ('unsafe-inline' scripts are already allowed on public pages).
 * - The other theme's photograph is not fetched on load. It is warmed up when the visitor
 *   approaches the theme toggle (hover, focus, touch) or, failing that, in idle time a few seconds
 *   after load; skipped on Data Saver / slow connections unless that theme is selected.
 * - `data-show` switches visibility only once the target image is decoded, so the visible
 *   photograph is never replaced by an unready one (no flash, no blank frame).
 * - The layers' children are managed outside React (suppressHydrationWarning) on purpose.
 */
export function HeroMedia({ day, night, alt }: { day: HeroPictureData; night?: HeroPictureData; alt: string }) {
  const media = useRef<HTMLDivElement>(null);
  const pictures: Partial<Record<Theme, { data: HeroPictureData; alt: string }>> = {
    day: { data: day, alt },
    ...(night && { night: { data: night, alt: '' } }),
  };

  const html = (theme: Theme) => {
    const entry = pictures[theme]!;
    const picture = heroPictureHtml(entry.data, { alt: entry.alt, className: styles.image ?? '', priority: true });
    if (theme === 'day') return picture;
    const script =
      `(function(){if(document.documentElement.getAttribute('data-theme')==='night'){` +
      `document.currentScript.insertAdjacentHTML('afterend',${JSON.stringify(picture).replace(/</g, '\\u003c')})}})()`;
    return `<script>${script}</script>`;
  };

  useEffect(() => {
    const root = document.documentElement;
    const el = media.current;
    if (!el) return;

    // iOS Chrome/Brave (unlike Safari) let 100svh follow the visible height, so the hero grew
    // whenever the toolbars collapsed on scroll and `object-fit: cover` zoomed the photograph.
    // On touch devices the hero height is therefore locked. The first reported height can be
    // larger than what is visible with the toolbars shown (the search panel would end up below
    // the screen edge), so while the page is still at the top the lock may only shrink; it
    // never grows because toolbars collapse, and a new width (rotation) starts over.
    const hero = el.closest<HTMLElement>('section');
    const touch = window.matchMedia('(hover: none) and (pointer: coarse)');
    let lockedWidth = 0;
    let lockedHeight = 0;
    const lockHeight = () => {
      if (!hero || !touch.matches) return;
      const { innerWidth: w, innerHeight: h } = window;
      if (w !== lockedWidth) {
        lockedWidth = w;
        lockedHeight = h;
      } else if (h < lockedHeight && window.scrollY === 0 && !document.activeElement?.matches('input, select, textarea')) {
        lockedHeight = h;
      } else return;
      hero.style.setProperty('--hero-height', `${lockedHeight}px`);
    };
    lockHeight();
    // Toolbars may settle after the first frame without a resize event on some browsers.
    const settle = window.setTimeout(lockHeight, 400);
    window.addEventListener('resize', lockHeight);
    const current = (): Theme => (root.getAttribute('data-theme') === 'night' ? 'night' : 'day');
    const imageOf = (theme: Theme, priority: boolean) => {
      const layer = el.querySelector<HTMLElement>(`[data-layer="${theme}"]`);
      const entry = pictures[theme];
      if (!layer || !entry) return null;
      if (!layer.querySelector('picture')) {
        layer.insertAdjacentHTML('beforeend', heroPictureHtml(entry.data, { alt: entry.alt, className: styles.image ?? '', priority }));
      }
      return layer.querySelector('img');
    };
    const decoded = (img: HTMLImageElement) =>
      new Promise<void>((resolve) => {
        const go = () => img.decode().then(resolve, resolve);
        if (img.complete && img.naturalWidth > 0) go();
        else img.addEventListener('load', go, { once: true });
      });

    let disposed = false;
    const sync = async () => {
      const wanted = current();
      const img = imageOf(wanted, true);
      if (!img) return;
      await decoded(img);
      if (!disposed && current() === wanted) el.dataset.show = wanted;
    };

    // Warm up the other theme: when the visitor nears the theme toggle, otherwise in idle time after load.
    const other: Theme = current() === 'night' ? 'day' : 'night';
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const frugal = connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? '');
    let idle: number | undefined;
    let timer: number | undefined;
    const warm = () => {
      if (disposed || frugal || !pictures[other]) return;
      imageOf(other, false);
    };
    const nearToggle = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('[data-theme-toggle]')) warm();
    };
    const schedule = () => {
      timer = window.setTimeout(() => {
        idle = typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(warm, { timeout: 4000 }) : undefined;
        if (idle === undefined) warm();
      }, 4000);
    };
    document.addEventListener('pointerover', nearToggle, { passive: true });
    document.addEventListener('focusin', nearToggle);
    document.addEventListener('touchstart', nearToggle, { passive: true });
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, { once: true });

    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      disposed = true;
      observer.disconnect();
      window.removeEventListener('resize', lockHeight);
      window.clearTimeout(settle);
      window.removeEventListener('load', schedule);
      document.removeEventListener('pointerover', nearToggle);
      document.removeEventListener('focusin', nearToggle);
      document.removeEventListener('touchstart', nearToggle);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (timer !== undefined) window.clearTimeout(timer);
    };
    // `pictures` is derived from props that never change for the page's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={media} className={styles.media}>
      <div className={styles.layer} data-layer="day" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html('day') }} />
      {night && (
        <div
          className={`${styles.layer} ${styles.nightLayer}`}
          data-layer="night"
          aria-hidden="true"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: html('night') }}
        />
      )}
    </div>
  );
}
