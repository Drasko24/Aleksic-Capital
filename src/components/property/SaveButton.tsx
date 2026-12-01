'use client';

import { messages } from '@/i18n';
import { useSavedProperty } from '@/lib/saved/store';
import { Icon } from '../ui/Icon';
import styles from './SaveButton.module.css';

interface SaveButtonProps {
  propertyId: string;
  title: string;
  variant?: 'overlay' | 'labeled';
  className?: string;
}

export function SaveButton({ propertyId, title, variant = 'overlay', className }: SaveButtonProps) {
  const { isSaved, toggle } = useSavedProperty(propertyId);
  const label = isSaved ? messages.save.removeAria(title) : messages.save.addAria(title);

  return (
    <button
      type="button"
      className={`${styles.button} ${styles[variant]} ${className ?? ''}`}
      aria-pressed={isSaved}
      aria-label={variant === 'overlay' ? label : undefined}
      title={variant === 'overlay' ? label : undefined}
      onClick={toggle}
      data-saved={isSaved || undefined}
    >
      <Icon name="heart" size={20} filled={isSaved} className={styles.icon} />
      {variant === 'labeled' && <span>{isSaved ? messages.save.saved : messages.save.save}</span>}
    </button>
  );
}
