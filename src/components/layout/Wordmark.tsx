import Image from 'next/image';
import { agency } from '@/config/agency';
import styles from './Wordmark.module.css';

/** Temporary text wordmark; renders the official logo automatically once configured. */
export function Wordmark({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
  if (agency.logo) {
    return (
      <Image src={agency.logo.src} width={agency.logo.width} height={agency.logo.height} alt={agency.name} priority />
    );
  }
  return (
    <span className={`${styles.wordmark} ${tone === 'light' ? styles.light : ''}`}>
      <span className={styles.primary}>{agency.wordmark.primary}</span>
      <span className={styles.secondary}>{agency.wordmark.secondary}</span>
    </span>
  );
}
