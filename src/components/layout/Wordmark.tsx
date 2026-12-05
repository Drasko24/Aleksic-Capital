import type { CSSProperties } from 'react';
import { agency } from '@/config/agency';
import styles from './Wordmark.module.css';

type Tone = 'dark' | 'light' | 'inherit';
type Size = 'header' | 'footer';

/**
 * Agency logo. The official logo is a monochrome mask painted with the current
 * text colour, so it follows the header's transparent (white) and solid (dark)
 * states. Falls back to the text wordmark when no logo is configured.
 * `inherit` follows the surrounding text colour.
 */
export function Wordmark({ tone = 'dark', size = 'header' }: { tone?: Tone; size?: Size }) {
  const toneClass = tone === 'dark' ? '' : styles[tone];

  if (agency.logo) {
    const { src, width, height } = agency.logo;
    const style = { '--logo-src': `url("${src}")`, '--logo-ratio': `${width} / ${height}` } as CSSProperties;
    return (
      <span
        role="img"
        aria-label={agency.name}
        className={`${styles.logo} ${styles[size]} ${toneClass}`}
        style={style}
      />
    );
  }

  return (
    <span className={`${styles.wordmark} ${toneClass}`}>
      <span className={styles.primary}>{agency.wordmark.primary}</span>
      <span className={styles.secondary}>{agency.wordmark.secondary}</span>
    </span>
  );
}
