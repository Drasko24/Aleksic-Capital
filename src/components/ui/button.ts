import styles from './button.module.css';

type Variant = 'primary' | 'secondary' | 'inverse';

/** Shared class builder so <Link> and <button> render identical buttons. */
export function buttonClass({
  variant = 'primary',
  size,
  block,
  className,
}: { variant?: Variant; size?: 'small'; block?: boolean; className?: string } = {}) {
  return [styles.button, styles[variant], size && styles[size], block && styles.block, className]
    .filter(Boolean)
    .join(' ');
}

export const textLinkClass = styles.textLink;
export const iconButtonClass = styles.iconButton;
