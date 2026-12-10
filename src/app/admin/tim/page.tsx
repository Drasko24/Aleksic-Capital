import type { Metadata } from 'next';
import { requireOwner } from '@/lib/server/authz';
import { getDb } from '@/lib/server/db';
import { listMembers, listPendingInvitations } from '@/lib/server/team';
import styles from '../admin.module.css';
import tim from './tim.module.css';
import { activateMemberAction, changeRoleAction, deactivateMemberAction, deleteMemberAction, inviteAction, renameMemberAction, resendInvitationAction, revokeInvitationAction } from './actions';
import { DeleteButton, InviteForm, NameForm, RoleForm, RowButton } from './TeamControls';

export const metadata: Metadata = { title: 'Tim', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const ROLE = { owner: 'Vlasnik', admin: 'Administrator' } as const;
const isExpired = (d: Date) => d.getTime() <= Date.now();
const fmt = (d: Date) => d.toLocaleString('sr-Latn-ME', { dateStyle: 'medium', timeStyle: 'short' });

export default async function TeamPage() {
  const me = await requireOwner();
  const db = getDb();
  const [members, invitations] = await Promise.all([listMembers(db), listPendingInvitations(db)]);

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>Tim</h1>
          <p className={styles.sub}>Pozivnice i nalozi osoblja. Pozivnica važi 48 sati i može se iskoristiti jednom. Ovu stranicu vidi samo vlasnik.</p>
        </div>
      </header>

      <section aria-labelledby="pozovi" className={styles.section}>
        <h2 id="pozovi" className={styles.sectionTitle}>Pozovi člana</h2>
        <InviteForm action={inviteAction} />
      </section>

      <section aria-labelledby="pozivnice" className={styles.section}>
        <h2 id="pozivnice" className={styles.sectionTitle}>Pozivnice na čekanju ({invitations.length})</h2>
        {invitations.length === 0 ? (
          <p className={styles.empty}>Nema pozivnica na čekanju.</p>
        ) : (
          <ul className={styles.rows}>
            {invitations.map((i) => {
              const expired = isExpired(i.expiresAt);
              return (
                <li key={i.id} className={styles.row}>
                  <div>
                    <p className={styles.rowTitle}>{i.email}</p>
                    <p className={styles.meta}>
                      <span>{ROLE[i.role as keyof typeof ROLE] ?? i.role}</span>
                      <span>{expired ? 'Istekla' : `Važi do ${fmt(i.expiresAt)}`}</span>
                      {!i.sentAt && <span>Mejl nije poslat</span>}
                    </p>
                  </div>
                  <div className={tim.controls}>
                    <RowButton action={resendInvitationAction} id={i.id} label="Pošalji ponovo" ariaLabel={`Pošalji ponovo pozivnicu: ${i.email}`} />
                    <RowButton action={revokeInvitationAction} id={i.id} label="Povuci" ariaLabel={`Povuci pozivnicu: ${i.email}`} danger />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="nalozi" className={styles.section}>
        <h2 id="nalozi" className={styles.sectionTitle}>Nalozi ({members.length})</h2>
        <ul className={styles.rows}>
          {members.map((m) => (
            <li key={m.id} className={styles.row}>
              <div>
                <p className={styles.rowTitle}>{m.name}</p>
                <p className={styles.meta}>
                  <span>{m.email}</span>
                  <span>{ROLE[m.role as keyof typeof ROLE] ?? m.role}</span>
                  {m.banned ? <span className={styles.danger}>Deaktiviran</span> : <span>Aktivan</span>}
                  {m.id === me.id && <span>Vi</span>}
                </p>
              </div>
              <div className={tim.memberControls}>
                <NameForm action={renameMemberAction} id={m.id} name={m.name} />
                {m.id !== me.id && (
                  <>
                  <RoleForm action={changeRoleAction} id={m.id} role={m.role} name={m.name} />
                  {m.banned ? (
                    <RowButton action={activateMemberAction} id={m.id} label="Aktiviraj" ariaLabel={`Aktiviraj nalog: ${m.name}`} />
                  ) : (
                    <RowButton action={deactivateMemberAction} id={m.id} label="Deaktiviraj" ariaLabel={`Deaktiviraj nalog: ${m.name}`} danger />
                  )}
                  <DeleteButton action={deleteMemberAction} id={m.id} name={m.name} />
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
