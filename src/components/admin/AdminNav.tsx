'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from '@/app/admin/admin.module.css';

export interface AdminNavItem {
  href: string;
  label: string;
}

// Aktivna stavka se bolduje kafenom bojom (aria-current="page"). „Oglasi“ obuhvata i uređivanje/pregled oglasa, osim „Novi oglas“.
const isActive = (href: string, path: string) => {
  if (href === '/admin') return path === '/admin' || (path.startsWith('/admin/nekretnine') && !path.startsWith('/admin/nekretnine/nova'));
  return path === href || path.startsWith(`${href}/`);
};

export function AdminNav({ items }: { items: AdminNavItem[] }) {
  const path = usePathname() ?? '';
  return (
    <nav className={styles.nav} aria-label="Administracija">
      {items.map((i) => (
        <Link key={i.href} href={i.href} className={styles.navLink} aria-current={isActive(i.href, path) ? 'page' : undefined}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
