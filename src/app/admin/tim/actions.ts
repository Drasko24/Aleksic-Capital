'use server';
import { revalidatePath } from 'next/cache';
import { ownerAction } from '@/lib/server/authz';
import { getDb } from '@/lib/server/db';
import { activateMember, changeMemberRole, createInvitation, deactivateMember, deleteMember, deliverInvitation, reissueInvitation, renameMember, revokeInvitation, TeamError } from '@/lib/server/team';

// Tim (samo vlasnik): pozivnice i nalozi. Svaka radnja je Server Action iza ownerAction (autentifikacija, uloga iz baze, tačan Origin).
// Loš ulaz se vraća kao poruka. Uloga nove pozivnice se bira ovdje na serveru (select vlasnika), nikad iz javnog zahtjeva.
export interface TeamState {
  ok: boolean;
  message?: string;
  warning?: string;
}
const BAD: TeamState = { ok: false, message: 'Neispravan zahtjev.' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === 'string' ? v : '';
};
const done = (message: string): TeamState => {
  revalidatePath('/admin/tim');
  return { ok: true, message };
};
async function guarded(work: () => Promise<TeamState>): Promise<TeamState> {
  try {
    return await work();
  } catch (e) {
    if (e instanceof TeamError) return { ok: false, message: e.message };
    console.error('Radnja nad timom nije uspjela:', e instanceof Error ? e.name : 'greška');
    return { ok: false, message: 'Radnja nije uspjela. Pokušajte ponovo.' };
  }
}

const SEND_FAILED = 'Pozivnica je sačuvana, ali mejl nije poslat. Pošaljite je ponovo iz liste pozivnica.';

export const inviteAction = ownerAction(async (staff, _prev: TeamState | null, formData: FormData): Promise<TeamState> => {
  if (!(formData instanceof FormData)) return BAD;
  return guarded(async () => {
    const db = getDb();
    const issued = await createInvitation(db, staff.id, { email: str(formData, 'email'), role: str(formData, 'role') });
    const sent = await deliverInvitation(db, issued, staff.name, staff.id);
    revalidatePath('/admin/tim');
    return sent ? { ok: true, message: 'Pozivnica je poslata.' } : { ok: true, warning: SEND_FAILED };
  });
});

export const resendInvitationAction = ownerAction(async (staff, _prev: TeamState | null, formData: FormData): Promise<TeamState> => {
  if (!(formData instanceof FormData)) return BAD;
  const id = str(formData, 'id');
  if (!UUID.test(id)) return BAD;
  return guarded(async () => {
    const db = getDb();
    const issued = await reissueInvitation(db, staff.id, id);
    const sent = await deliverInvitation(db, issued, staff.name, staff.id);
    revalidatePath('/admin/tim');
    return sent ? { ok: true, message: 'Pozivnica je ponovo poslata; prethodni link više ne važi.' } : { ok: true, warning: SEND_FAILED };
  });
});

export const revokeInvitationAction = ownerAction(async (staff, _prev: TeamState | null, formData: FormData): Promise<TeamState> => {
  if (!(formData instanceof FormData)) return BAD;
  const id = str(formData, 'id');
  if (!UUID.test(id)) return BAD;
  return guarded(async () => {
    await revokeInvitation(getDb(), staff.id, id);
    return done('Pozivnica je povučena.');
  });
});

export const deactivateMemberAction = ownerAction(async (staff, _prev: TeamState | null, formData: FormData): Promise<TeamState> => {
  if (!(formData instanceof FormData)) return BAD;
  const id = str(formData, 'id');
  if (!ID.test(id)) return BAD;
  return guarded(async () => {
    await deactivateMember(getDb(), staff.id, id);
    return done('Nalog je deaktiviran, sve njegove sesije su ugašene.');
  });
});

export const deleteMemberAction = ownerAction(async (staff, _prev: TeamState | null, formData: FormData): Promise<TeamState> => {
  if (!(formData instanceof FormData)) return BAD;
  const id = str(formData, 'id');
  if (!ID.test(id)) return BAD;
  return guarded(async () => {
    await deleteMember(getDb(), staff.id, id);
    return done('Nalog je trajno obrisan.');
  });
});

export const activateMemberAction = ownerAction(async (staff, _prev: TeamState | null, formData: FormData): Promise<TeamState> => {
  if (!(formData instanceof FormData)) return BAD;
  const id = str(formData, 'id');
  if (!ID.test(id)) return BAD;
  return guarded(async () => {
    await activateMember(getDb(), staff.id, id);
    return done('Nalog je ponovo aktivan.');
  });
});

export const changeRoleAction = ownerAction(async (staff, _prev: TeamState | null, formData: FormData): Promise<TeamState> => {
  if (!(formData instanceof FormData)) return BAD;
  const id = str(formData, 'id');
  if (!ID.test(id)) return BAD;
  return guarded(async () => {
    await changeMemberRole(getDb(), staff.id, id, str(formData, 'role'));
    return done('Uloga je promijenjena.');
  });
});

export const renameMemberAction = ownerAction(async (staff, _prev: TeamState | null, formData: FormData): Promise<TeamState> => {
  if (!(formData instanceof FormData)) return BAD;
  const id = str(formData, 'id');
  if (!ID.test(id)) return BAD;
  return guarded(async () => {
    await renameMember(getDb(), staff.id, id, str(formData, 'name'));
    return done('Prikazano ime je sačuvano.');
  });
});
