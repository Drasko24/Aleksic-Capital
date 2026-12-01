import styles from './SectionHeader.module.css';

interface SectionHeaderProps {
  id?: string;
  eyebrow?: string;
  title: string;
  intro?: React.ReactNode;
  action?: React.ReactNode;
  as?: 'h1' | 'h2';
}

export function SectionHeader({ id, eyebrow, title, intro, action, as: Heading = 'h2' }: SectionHeaderProps) {
  return (
    <div className={styles.header}>
      <div className={styles.text}>
        {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
        <Heading id={id} className={styles.title}>
          {title}
        </Heading>
        {intro && <div className={styles.intro}>{intro}</div>}
      </div>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
