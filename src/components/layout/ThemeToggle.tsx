'use client';

import { messages } from '@/i18n';
import { setTheme, useTheme } from '@/lib/theme/store';
import { Icon } from '../ui/Icon';
import styles from './SiteHeader.module.css';

/** Bare icon button: moon in daytime (switch to night), sun at night (switch to day). */
export function ThemeToggle() {
  const theme = useTheme();
  const night = theme === 'night';
  return (
    <button
      type="button"
      data-theme-toggle=""
      className={styles.themeButton}
      onClick={() => setTheme(night ? 'day' : 'night')}
      aria-label={night ? messages.nav.switchToDay : messages.nav.switchToNight}
    >
      <Icon name={night ? 'sun' : 'moon'} size={22} />
    </button>
  );
}
