import { Icon } from './Icon';
import styles from './DemoNotice.module.css';

/** Clearly identifies demonstration content. Rendered only while agency.demoMode is on. */
export function DemoNotice({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={`${styles.notice} ${className ?? ''}`}>
      <Icon name="info" size={18} className={styles.icon} />
      <span>{children}</span>
    </p>
  );
}
