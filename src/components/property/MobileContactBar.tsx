'use client';

import { useEffect, useState } from 'react';
import { formatPrice } from '@/lib/format';
import type { Price } from '@/lib/properties/types';
import { buttonClass } from '../ui/button';
import styles from './MobileContactBar.module.css';

/**
 * Detail pages only: compact bar under 1024px that jumps to the inquiry form.
 * Hides itself while the form is on screen so it never covers the form.
 */
export function MobileContactBar({ price, targetId = 'upit' }: { price: Price | null; targetId?: string }) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const target = document.getElementById(targetId);
    if (!target || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => setHidden(Boolean(entry?.isIntersecting)), {
      rootMargin: '0px 0px -10% 0px',
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [targetId]);

  return (
    <div className={styles.bar} data-hidden={hidden || undefined} inert={hidden}>
      <p className={`${styles.price} tabular`}>{formatPrice(price)}</p>
      <a href={`#${targetId}`} className={buttonClass({ size: 'small' })}>
        Pošaljite upit
      </a>
    </div>
  );
}
