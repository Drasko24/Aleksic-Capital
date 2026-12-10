'use server';

import { removeFiles, deletePhoto, reorderPhotos, setCover } from '@/lib/server/admin-photos';
import { finalizeMutation, type ActionState } from '@/lib/server/admin-mutation';
import { adminAction } from '@/lib/server/authz';
import { getDb } from '@/lib/server/db';

// Redosljed, naslovna i brisanje fotografija: Server Actions iza adminAction, jedna transakcija (mutacija + audit),
// `updateTag` tek poslije commita; fajlovi se brišu tek poslije commita. Upload je Route Handler (/api/admin/photos).
const PROPERTY_ID = /^[A-Za-z0-9_-]{1,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BAD: ActionState = { ok: false, message: 'Neispravan zahtjev.' };
const pidOf = (v: unknown) => (typeof v === 'string' && PROPERTY_ID.test(v) ? v : null);
const uuidOf = (v: unknown) => (typeof v === 'string' && UUID.test(v) ? v : null);

export const reorderPhotosAction = adminAction(async (staff, propertyId: string, orderedIds: string[]): Promise<ActionState> => {
  const pid = pidOf(propertyId);
  if (!pid || !Array.isArray(orderedIds) || orderedIds.length > 40) return BAD;
  const ids = orderedIds.map(uuidOf);
  if (ids.some((i) => i === null)) return BAD;
  const db = getDb();
  return finalizeMutation(await reorderPhotos(db, staff.id, pid, ids as string[]), { db, actorId: staff.id, successMessage: 'Redosljed je sačuvan.' });
});

export const setCoverAction = adminAction(async (staff, propertyId: string, imageId: string): Promise<ActionState> => {
  const pid = pidOf(propertyId);
  const iid = uuidOf(imageId);
  if (!pid || !iid) return BAD;
  const db = getDb();
  return finalizeMutation(await setCover(db, staff.id, pid, iid), { db, actorId: staff.id, successMessage: 'Naslovna fotografija je promijenjena.' });
});

export const deletePhotoAction = adminAction(async (staff, propertyId: string, imageId: string): Promise<ActionState> => {
  const pid = pidOf(propertyId);
  const iid = uuidOf(imageId);
  if (!pid || !iid) return BAD;
  const db = getDb();
  const result = await deletePhoto(db, staff.id, pid, iid);
  const state = await finalizeMutation(result, { db, actorId: staff.id, successMessage: 'Fotografija je obrisana.' });
  if (result.ok) {
    const cleaned = await removeFiles(db, staff.id, pid, result.files); // tek poslije commita
    if (!cleaned && state.ok && !state.warning) state.warning = 'Fotografija je obrisana, ali neki fajlovi nisu uklonjeni s diska. Biće počišćeni skriptom orphans.';
  }
  return state;
});
