import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import { getStaff } from '@/lib/server/authz';
import { signOutAction } from './actions';
import styles from './admin.module.css';

// Samo okvir (navigacija). Autorizacija je u svakoj stranici (requireAdmin/requireOwner) i Actionu; layout ne štiti ništa.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaff();
  return (
    <>
      {staff && (
        <div className={styles.shell}>
          <div className={`container ${styles.bar}`}>
            <p className={styles.eyebrow}>Administracija</p>
            <nav className={styles.nav} aria-label="Administracija">
              <Link href="/admin" className={styles.navLink}>Oglasi</Link>
              <Link href="/admin/nekretnine/nova" className={styles.navLink}>Novi oglas</Link>
              {staff.role === 'owner' && <Link href="/admin/tim" className={styles.navLink}>Tim</Link>}
            {staff.role === 'owner' && <Link href="/admin/audit" className={styles.navLink}>Audit</Link>}
            <Link href="/admin/nalog" className={styles.navLink}>Nalog</Link>
            </nav>
            <div className={styles.who}>
              <span>{staff.name} · {staff.role === 'owner' ? 'vlasnik' : 'administrator'}</span>
              <form action={signOutAction}>
                <button type="submit" className={buttonClass({ variant: 'secondary', size: 'small' })}>Odjavi se</button>
              </form>
            </div>
          </div>
        </div>
      )}
      {children}
    </>
  );
}
