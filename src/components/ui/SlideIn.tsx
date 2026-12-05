'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './SlideIn.module.css';

/**
 * Slides its content in from the left or right edge the first time it scrolls into view.
 * Server-rendered content is fully visible (no JavaScript, crawlers, reduced motion, or content
 * already on screen at load); only content that starts below the fold is hidden after mount.
 */
export function SlideIn({ from, children }: { from: 'left' | 'right'; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'idle' | 'hidden' | 'shown'>('idle');

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.9) return;

    setState('hidden');
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setState('shown');
          observer.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={styles.slide} data-from={from} data-state={state}>
      {children}
    </div>
  );
}
