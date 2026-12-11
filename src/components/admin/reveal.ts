'use client';

import { useEffect, useRef } from 'react';

/** Skroluje element u vidno polje; poštuje „smanji kretanje“. `scroll-padding-top` iz globals.css čuva razmak ispod zaglavlja. */
export function revealElement(el: HTMLElement | null, block: ScrollLogicalPosition = 'center'): void {
  if (!el) return;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block, behavior: calm ? 'auto' : 'smooth' });
}

/**
 * Vraća ref za element poruke; kad se `trigger` promijeni na novu (istinitu) vrijednost, poruka se skroluje u vidno polje.
 * Tako i uspjeh i greška svake admin radnje primijete se čak i ako je dugme dolje ili izvan ekrana.
 */
export function useRevealOnChange<T extends HTMLElement = HTMLParagraphElement>(trigger: unknown, block: ScrollLogicalPosition = 'center') {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (trigger) revealElement(ref.current, block);
  }, [trigger, block]);
  return ref;
}
