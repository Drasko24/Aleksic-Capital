import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import { requireOwner } from '@/lib/server/authz';
import { getDb } from '@/lib/server/db';
import { AUDIT_PAGE_SIZES, listRecentAudit } from '@/lib/server/team';
import styles from '../admin.module.css';
import audit from './audit.module.css';

export const metadata: Metadata = { title: 'Audit', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const LABELS: Record<string, string> = {
  'auth.login.succeeded': 'Prijava',
  'auth.login.failed': 'Neuspjela prijava',
  'auth.logout': 'Odjava',
  'auth.password.changed': 'Promjena lozinke',
  'auth.password.reset_requested': 'Zahtjev za reset lozinke',
  'auth.password.reset': 'Reset lozinke',
  'user.created': 'Nalog kreiran',
  'user.deactivated': 'Nalog deaktiviran',
  'user.activated': 'Nalog aktiviran',
  'user.role_changed': 'Uloga promijenjena',
  'invitation.created': 'Pozivnica kreirana',
  'invitation.resent': 'Pozivnica ponovo poslata',
  'invitation.revoked': 'Pozivnica povučena',
  'invitation.accepted': 'Pozivnica prihvaćena',
  'invitation.send_failed': 'Slanje pozivnice nije uspjelo',
};

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  await requireOwner();
  const requested = Number((await searchParams).n);
  const n = (AUDIT_PAGE_SIZES as readonly number[]).includes(requested) ? requested : 100;
  const rows = await listRecentAudit(getDb(), n);

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>Audit</h1>
          <p className={styles.sub}>Zadnjih {n} događaja, najnoviji prvi. Zapisi ne sadrže email adrese, lozinke ni tokene.</p>
        </div>
        <nav className={audit.sizes} aria-label="Broj događaja">
          {AUDIT_PAGE_SIZES.map((s) => (
            <Link key={s} href={`/admin/audit?n=${s}`} className={buttonClass({ variant: s === n ? 'primary' : 'secondary', size: 'small' })} aria-current={s === n ? 'true' : undefined}>
              {s}
            </Link>
          ))}
        </nav>
      </header>

      {rows.length === 0 ? (
        <p className={styles.empty}>Još nema zabilježenih događaja.</p>
      ) : (
        <div className={audit.scroll} role="region" aria-label="Audit događaji" tabIndex={0}>
          <table className={audit.table}>
            <thead>
              <tr>
                <th scope="col">Vrijeme</th>
                <th scope="col">Događaj</th>
                <th scope="col">Izvršilac</th>
                <th scope="col">Stavka</th>
                <th scope="col">Detalji</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="tabular">{r.at.toLocaleString('sr-Latn-ME', { dateStyle: 'short', timeStyle: 'medium' })}</td>
                  <td>{LABELS[r.action] ?? r.action}</td>
                  <td>{r.actorName ?? '—'}</td>
                  <td>{r.entity ? `${r.entity}${r.entityId ? ` · ${r.entityId.slice(0, 8)}` : ''}` : '—'}</td>
                  <td>{Object.entries(r.details ?? {}).map(([k, v]) => `${k}: ${String(v)}`).join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
