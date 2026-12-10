import { buttonClass } from '@/components/ui/button';
import { AdminNav, type AdminNavItem } from '@/components/admin/AdminNav';
import { canViewAudit, getStaff } from '@/lib/server/authz';
import { signOutAction } from './actions';
import styles from './admin.module.css';

// Samo okvir (navigacija). Autorizacija je u svakoj stranici (requireAdmin/requireOwner) i Actionu; layout ne štiti ništa.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaff();
  const navItems: AdminNavItem[] = staff
    ? [
        { href: '/admin', label: 'Oglasi' },
        { href: '/admin/nekretnine/nova', label: 'Novi oglas' },
        ...(staff.role === 'owner' ? [{ href: '/admin/tim', label: 'Tim' }] : []),
        ...(canViewAudit(staff) ? [{ href: '/admin/audit', label: 'Audit' }] : []),
        { href: '/admin/nalog', label: 'Nalog' },
      ]
    : [];
  return (
    <>
      {staff && (
        <div className={styles.shell}>
          <div className={`container ${styles.bar}`}>
            <p className={styles.eyebrow}>Administracija</p>
            <AdminNav items={navItems} />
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
