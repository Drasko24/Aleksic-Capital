'use client';

import { useEffect, useRef } from 'react';
import type { HeroPictureData } from '@/data/images/hero';
import { heroPictureHtml } from './heroMarkup';
import styles from './Hero.module.css';

type Theme = 'day' | 'night';

/**
 * Hero photographs for both themes, loading only what is needed.
 *
 * - The server HTML contains no <img>. Each theme layer holds a tiny inline script that runs
 *   during parsing, reads <html data-theme> (already set by THEME_INIT_SCRIPT in <head>) and
 *   inserts the <picture> only for the active theme. A returning Night visitor therefore never
 *   requests the day photograph, and the browser still picks the orientation and AVIF/WebP
 *   natively. The page stays fully static: no cookies, no dynamic rendering.
 * - No JavaScript: a <noscript> day photograph.
 * - After the page has loaded (and the browser is idle) the other theme's photograph is
 *   fetched at low priority — skipped on Data Saver unless that theme is selected.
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
    const script =
      `(function(){var n=document.documentElement.getAttribute('data-theme')==='night';` +
      `if(n===${theme === 'night'}){document.currentScript.insertAdjacentHTML('afterend',${JSON.stringify(picture).replace(/</g, '\\u003c')})}})()`;
    return `<script>${script}</script>` + (theme === 'day' ? `<noscript>${picture}</noscript>` : '');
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

    // Warm up the other theme once the critical resources are done.
    const other: Theme = current() === 'night' ? 'day' : 'night';
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    let idle: number | undefined;
    let timer: number | undefined;
    const warm = () => {
      if (disposed || saveData || !pictures[other]) return;
      imageOf(other, false);
    };
    const schedule = () => {
      if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(warm, { timeout: 4000 });
      else timer = window.setTimeout(warm, 1500);
    };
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
