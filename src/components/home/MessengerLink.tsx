'use client';

import type { MouseEvent } from 'react';
import { BrandIcon } from '../ui/BrandIcon';
import styles from './ContactSection.module.css';

const channels = {
  whatsapp: { label: 'WhatsApp', url: (n: string) => `https://wa.me/${n}`, external: true },
  viber: { label: 'Viber', url: (n: string) => `viber://chat?number=%2B${n}`, external: false },
} as const;

/** Next index in a per-browser round-robin. The first click of a new visitor starts at a random number. */
function nextIndex(channel: string, length: number): number {
  const key = `messenger-rotation:${channel}`;
  try {
    const last = Number(localStorage.getItem(key));
    const next = localStorage.getItem(key) === null ? Math.floor(Math.random() * length) : (last + 1) % length;
    localStorage.setItem(key, String(next));
    return next;
  } catch {
    return Math.floor(Math.random() * length); // storage blocked: random still balances over many visitors
  }
}

/**
 * Round-robin messenger shortcut: each click opens a chat with the next configured number.
 * The rendered href (first number) is the fallback for middle-click, no-JS and crawlers.
 */
export function MessengerLink({ channel, numbers }: { channel: keyof typeof channels; numbers: string[] }) {
  if (numbers.length === 0) return null;
  const { label, url, external } = channels[channel];

  const rotate = (e: MouseEvent<HTMLAnchorElement>) => {
    if (numbers.length > 1) e.currentTarget.href = url(numbers[nextIndex(channel, numbers.length)]!);
  };

  return (
    <a
      href={url(numbers[0]!)}
      onClick={rotate}
      className={styles.socialLink}
      {...(external && { target: '_blank', rel: 'noopener noreferrer' })}
    >
      <BrandIcon name={channel} />
      <span className="visually-hidden">
        {label}
        {external ? ' (otvara se u novom prozoru)' : ''}
      </span>
    </a>
  );
}
