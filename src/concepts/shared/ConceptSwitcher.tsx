import Link from 'next/link';
import styles from './ConceptSwitcher.module.css';

const items = [
  { href: '/koncepti/a', label: 'A · Rezidencijalni editorijal' },
  { href: '/koncepti/b', label: 'B · Fotografija u prvom planu' },
  { href: '/koncepti/c', label: 'C · Urbani' },
  { href: '/', label: 'Trenutna naslovna' },
];

/** Development-only navigation between concept previews (end of each preview page). */
export function ConceptSwitcher({ current }: { current: string }) {
  return (
    <nav className={styles.bar} aria-label="Pregled dizajn koncepata">
      <p className={styles.note}>
        Razvojni pregled koncepta — prikazani su samo zaglavlje, uvodni dio, pretraga i prelaz u izdvojenu ponudu.
      </p>
      <ul role="list" className={styles.list}>
        {items.map((i) => (
          <li key={i.href}>
            <Link href={i.href} aria-current={i.href === current ? 'page' : undefined} className={styles.link}>
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
