'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { AUTO_PRELOAD_MAX, canPreload, preloadDetailCover } from '@/lib/preload';

/** Cards that were preloaded without interaction (phone, in view); capped at AUTO_PRELOAD_MAX per page load. */
let autoCount = 0;
const PHONE = '(max-width: 767px)';

/**
 * Renders nothing. Warms the listing for the card it sits in: on pointer hover or touch start the detail's cover
 * photograph is fetched at the exact size and the route is prefetched; on a phone the first few cards that scroll into view
 * are warmed pre-emptively. Skipped entirely with data saver or a 2g connection.
 */
export function CardPreload({ href, cover }: { href: string; cover: string }) {
  const router = useRouter();
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const card = marker.current?.closest('article');
    if (!card) return;
    let warmed = false;
    const warm = () => {
      if (warmed || !canPreload()) return;
      warmed = true;
      preloadDetailCover(cover);
      router.prefetch(href);
    };
    card.addEventListener('pointerenter', warm, { passive: true });
    card.addEventListener('touchstart', warm, { passive: true });

    let observer: IntersectionObserver | undefined;
    if (window.matchMedia(PHONE).matches && 'IntersectionObserver' in window) {
      observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          observer?.disconnect();
          if (autoCount >= AUTO_PRELOAD_MAX || !canPreload()) return;
          autoCount += 1;
          warm();
        },
        { threshold: 0.5 },
      );
      observer.observe(card);
    }
    return () => {
      card.removeEventListener('pointerenter', warm);
      card.removeEventListener('touchstart', warm);
      observer?.disconnect();
    };
  }, [cover, href, router]);

  return <span ref={marker} hidden />;
}
