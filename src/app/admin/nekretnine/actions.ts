'use server';

import { redirect } from 'next/navigation';
import { agency } from '@/config/agency';
import { cityIds } from '@/data/locations';
import { AVAILABILITIES, formToRaw, parsePropertyInput } from '@/lib/admin/property-input';
import { removeFiles } from '@/lib/server/admin-photos';
import { createProperty, deleteDraft, setAvailability, setFeatured, setPublication, updateProperty } from '@/lib/server/admin-properties';
import { finalizeMutation, type ActionState } from '@/lib/server/admin-mutation';
import { adminAction } from '@/lib/server/authz';
import { getDb } from '@/lib/server/db';

// Sve mutacije oglasa su Server Actions iza adminAction (server-side autorizacija), sa zod validacijom (.strict()),
// jednom DB transakcijom (mutacija + audit) i `updateTag` tek poslije commita (admin-mutation.ts).
// Loš unos vraća poruke za formu; ništa od ovoga ne baca grešku zbog unosa.
const NOT_FOUND: ActionState = { ok: false, message: 'Oglas ne postoji.' };
const idOf = (id: unknown) => (typeof id === 'string' && id.length > 0 && id.length <= 64 ? id : null);
const formOf = (v: unknown) => (v instanceof FormData ? v : null);
const parseCtx = { cities: cityIds, agents: agency.team.map((m) => m.slug) };

function parseForm(form: FormData | null) {
  if (!form) return { ok: false as const, errors: {}, message: 'Obrazac nije poslan.' };
  return parsePropertyInput(formToRaw(form), parseCtx);
}

async function createDraft(staff: { id: string }, form?: FormData): Promise<ActionState> {
  const parsed = parseForm(formOf(form));
  if (!parsed.ok) return { ok: false, errors: parsed.errors, message: parsed.message };
  const db = getDb();
  const result = await createProperty(db, staff.id, parsed.value);
  return finalizeMutation(result, { db, actorId: staff.id, successMessage: 'Nacrt je kreiran.' });
}

export const createPropertyAction = adminAction(async (staff, _prev?: ActionState | null, form?: FormData): Promise<ActionState> => {
  const state = await createDraft(staff, form);
  if (state.ok && state.id) redirect(`/admin/nekretnine/${state.id}?novo=1`);
  return state;
});

/** Isto kao createPropertyAction, ali bez preusmjeravanja: stranica „Novi oglas“ poslije toga šalje fotografije i objavljuje u istom toku. */
export const createDraftAction = adminAction(async (staff, _prev?: ActionState | null, form?: FormData): Promise<ActionState> => createDraft(staff, form));

export const updatePropertyAction = adminAction(async (staff, id: string, _prev?: ActionState | null, form?: FormData): Promise<ActionState> => {
  const pid = idOf(id);
  if (!pid) return NOT_FOUND;
  const parsed = parseForm(formOf(form));
  if (!parsed.ok) return { ok: false, errors: parsed.errors, message: parsed.message };
  const db = getDb();
  return finalizeMutation(await updateProperty(db, staff.id, pid, parsed.value), { db, actorId: staff.id, successMessage: 'Izmjene su sačuvane.' });
});

export const publishPropertyAction = adminAction(async (staff, id: string): Promise<ActionState> => {
  const pid = idOf(id);
  if (!pid) return NOT_FOUND;
  const db = getDb();
  return finalizeMutation(await setPublication(db, staff.id, pid, 'published'), { db, actorId: staff.id, successMessage: 'Oglas je objavljen.' });
});

export const archivePropertyAction = adminAction(async (staff, id: string): Promise<ActionState> => {
  const pid = idOf(id);
  if (!pid) return NOT_FOUND;
  const db = getDb();
  return finalizeMutation(await setPublication(db, staff.id, pid, 'archived'), { db, actorId: staff.id, successMessage: 'Oglas je arhiviran.' });
});

export const setAvailabilityAction = adminAction(async (staff, id: string, _prev?: ActionState | null, form?: FormData): Promise<ActionState> => {
  const pid = idOf(id);
  if (!pid) return NOT_FOUND;
  const value = formOf(form)?.get('availability');
  const to = AVAILABILITIES.find((a) => a === value);
  if (!to) return { ok: false, message: 'Izaberite dostupnost.', errors: { availability: 'Izaberite dostupnost.' } };
  const db = getDb();
  return finalizeMutation(await setAvailability(db, staff.id, pid, to), { db, actorId: staff.id, successMessage: 'Dostupnost je promijenjena.' });
});

export const setFeaturedAction = adminAction(async (staff, id: string, _prev?: ActionState | null, form?: FormData): Promise<ActionState> => {
  const pid = idOf(id);
  if (!pid) return NOT_FOUND;
  const value = formOf(form)?.get('featured');
  if (value !== 'true' && value !== 'false') return { ok: false, message: 'Neispravan zahtjev.' };
  const db = getDb();
  const on = value === 'true';
  return finalizeMutation(await setFeatured(db, staff.id, pid, on), { db, actorId: staff.id, successMessage: on ? 'Oglas je istaknut.' : 'Oglas više nije istaknut.' });
});

export const deletePropertyAction = adminAction(async (staff, id: string, _prev?: ActionState | null, form?: FormData): Promise<ActionState> => {
  const pid = idOf(id);
  if (!pid) return NOT_FOUND;
  if (formOf(form)?.get('confirm') !== 'obrisi') return { ok: false, message: 'Brisanje nije potvrđeno.' };
  const db = getDb();
  const result = await deleteDraft(db, staff.id, pid);
  if (result.ok && result.files?.length) await removeFiles(db, staff.id, pid, result.files); // tek poslije commita
  const state = await finalizeMutation(result, { db, actorId: staff.id, successMessage: 'Nacrt je obrisan.' });
  if (state.ok) redirect('/admin?obrisano=1');
  return state;
});
