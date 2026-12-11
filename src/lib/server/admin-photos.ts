import 'server-only';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { variantWidths } from '@/lib/media';
import { audit } from './audit';
import { deleteVariants, newStorageKeyFromUpload, saveVariants } from './storage';
import type { ProcessedImage } from './images';
import type { Db, Failure } from './admin-properties';

// Fotografije oglasa (plan §7, faza 6). Svaka mutacija: provjera + upis + audit u ISTOJ transakciji, uz zaključan red
// oglasa (SELECT … FOR UPDATE), što serijalizuje paralelne upload-e, brisanja i objavu istog oglasa. Fajlovi se brišu
// TEK poslije commita (`removeFiles`); pri neuspjelom upisu u bazu uklanjaju se tek upisane varijante (rollback uploada).
const { property, propertyImage } = schema;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export const MAX_PHOTOS = 40;

export type PhotoFailure = Failure;
export interface PhotoFile {
  key: string;
  width: number;
}
export type PhotoResult<T = object> = ({ ok: true; id: string; slugs: string[] } & T) | PhotoFailure;
const fail = (code: Failure['code'], message: string): PhotoFailure => ({ ok: false, code, message });

const filesOf = (key: string, width: number): PhotoFile[] => variantWidths(width).map((w) => ({ key, width: w }));

async function lockProperty(t: Tx, id: string) {
  const [row] = await t.select({ id: property.id, slug: property.slug, title: property.title, publication: property.publication }).from(property).where(eq(property.id, id)).for('update');
  return row ?? null;
}

export async function listPhotos(db: Pick<Db, 'select'>, propertyId: string) {
  return db
    .select({ id: propertyImage.id, storageKey: propertyImage.storageKey, width: propertyImage.width, height: propertyImage.height, alt: propertyImage.alt, position: propertyImage.position })
    .from(propertyImage)
    .where(eq(propertyImage.propertyId, propertyId))
    .orderBy(asc(propertyImage.position));
}

/** Brza provjera prije čitanja tijela zahtjeva: oglas postoji, ima mjesta, ili je ovaj uploadId već obrađen. */
export async function precheckUpload(db: Db, propertyId: string, uploadId: string): Promise<{ status: 'ok' | 'not_found' | 'photo_limit' | 'duplicate'; existing?: { id: string; position: number } }> {
  const [p] = await db.select({ id: property.id }).from(property).where(eq(property.id, propertyId)).limit(1);
  if (!p) return { status: 'not_found' };
  const key = newStorageKeyFromUpload(propertyId, uploadId);
  const [dup] = await db.select({ id: propertyImage.id, position: propertyImage.position }).from(propertyImage).where(eq(propertyImage.storageKey, key)).limit(1);
  if (dup) return { status: 'duplicate', existing: dup };
  const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(propertyImage).where(eq(propertyImage.propertyId, propertyId));
  return { status: n >= MAX_PHOTOS ? 'photo_limit' : 'ok' };
}

/**
 * Dodaje obrađenu fotografiju. Ključ je izveden iz `uploadId` (UUID koji generiše klijent), pa ponavljanje istog zahtjeva
 * poslije izgubljenog odgovora ne pravi duplikat: UNIQUE(storage_key) → postojeći red, `duplicate: true`.
 * Varijante se upisuju PRIJE transakcije; ako transakcija ne uspije (limit, oglas obrisan, greška baze), brišu se.
 */
export async function addPhoto(
  db: Db,
  actorId: string | null,
  propertyId: string,
  uploadId: string,
  processed: ProcessedImage,
  hooks: { save?: typeof saveVariants; remove?: typeof deleteVariants } = {},
): Promise<PhotoResult<{ position: number; duplicate: boolean }>> {
  const save = hooks.save ?? saveVariants;
  const remove = hooks.remove ?? deleteVariants;
  const key = newStorageKeyFromUpload(propertyId, uploadId);
  let widths = processed.variants.map((v) => v.width);
  try {
    widths = await save(key, processed.variants);
  } catch (e) {
    await cleanupAfterFailedInsert(db, key, widths, remove); // djelimičan upis: ukloni sve što je moglo nastati
    throw e;
  }
  let result: PhotoResult<{ position: number; duplicate: boolean }>;
  try {
    result = await db.transaction(async (t) => {
      const p = await lockProperty(t, propertyId);
      if (!p) return fail('not_found', 'Oglas ne postoji.');
      const [dup] = await t.select({ id: propertyImage.id, position: propertyImage.position }).from(propertyImage).where(eq(propertyImage.storageKey, key)).limit(1);
      if (dup) return { ok: true as const, id: dup.id, slugs: [p.slug], position: dup.position, duplicate: true };
      const [{ n, max } = { n: 0, max: -1 }] = await t
        .select({ n: count(), max: sql<number>`coalesce(max(${propertyImage.position}), -1)` })
        .from(propertyImage)
        .where(eq(propertyImage.propertyId, propertyId));
      if (n >= MAX_PHOTOS) return fail('photo_limit', `Oglas može imati najviše ${MAX_PHOTOS} fotografija.`);
      const position = max + 1;
      const [row] = await t
        .insert(propertyImage)
        .values({ propertyId, storageKey: key, width: processed.width, height: processed.height, alt: `${p.title.slice(0, 120)}, fotografija ${position + 1}`, position, blurDataUrl: processed.blurDataUrl })
        .returning({ id: propertyImage.id });
      await t.update(property).set({ updatedAt: new Date() }).where(eq(property.id, propertyId));
      await audit(t, { action: 'property.photo_added', actorId, entity: 'property', entityId: propertyId, details: { imageId: row!.id, position, variants: widths.length } });
      return { ok: true as const, id: row!.id, slugs: [p.slug], position, duplicate: false };
    });
  } catch (e) {
    await cleanupAfterFailedInsert(db, key, widths, remove);
    throw e;
  }
  // Odbijeno (nije upisano) ili duplikat (fajlovi su isti kao već upisani): ništa se ne briše osim kod odbijanja.
  if (!result.ok) await cleanupAfterFailedInsert(db, key, widths, remove);
  return result;
}

/** Varijante se brišu samo ako ključ nije u bazi (paralelni ponovljeni zahtjev ga je možda upisao). */
async function cleanupAfterFailedInsert(db: Db, key: string, widths: number[], remove: typeof deleteVariants): Promise<void> {
  try {
    const [exists] = await db.select({ id: propertyImage.id }).from(propertyImage).where(eq(propertyImage.storageKey, key)).limit(1);
    if (!exists) await remove(key, widths);
  } catch (e) {
    console.error('Čišćenje varijanti poslije neuspjelog upisa nije uspjelo:', e instanceof Error ? e.message : String(e));
  }
}

async function loadOrdered(t: Tx, propertyId: string) {
  return t.select({ id: propertyImage.id, storageKey: propertyImage.storageKey, width: propertyImage.width }).from(propertyImage).where(eq(propertyImage.propertyId, propertyId)).orderBy(asc(propertyImage.position));
}

/** Pozicije 0..n-1 po datom redosljedu; UNIQUE je DEFERRABLE, pa međustanja unutar transakcije ne smetaju. */
async function writeOrder(t: Tx, propertyId: string, ids: string[]) {
  for (const [position, id] of ids.entries()) {
    await t.update(propertyImage).set({ position }).where(and(eq(propertyImage.id, id), eq(propertyImage.propertyId, propertyId)));
  }
}

export async function reorderPhotos(db: Db, actorId: string | null, propertyId: string, orderedIds: string[]): Promise<PhotoResult> {
  return db.transaction(async (t) => {
    const p = await lockProperty(t, propertyId);
    if (!p) return fail('not_found', 'Oglas ne postoji.');
    const current = await loadOrdered(t, propertyId);
    const same = current.length === orderedIds.length && new Set(orderedIds).size === orderedIds.length && current.every((c) => orderedIds.includes(c.id));
    if (!same) return fail('order_mismatch', 'Spisak fotografija se u međuvremenu promijenio. Osvježite stranicu i pokušajte ponovo.');
    const unchanged = current.every((c, i) => c.id === orderedIds[i]);
    if (!unchanged) {
      await writeOrder(t, propertyId, orderedIds);
      await t.update(property).set({ updatedAt: new Date() }).where(eq(property.id, propertyId));
      await audit(t, { action: 'property.photos_reordered', actorId, entity: 'property', entityId: propertyId, details: { count: orderedIds.length, coverChanged: current[0]?.id !== orderedIds[0] } });
    }
    return { ok: true as const, id: propertyId, slugs: [p.slug] };
  });
}

/** Naslovna je fotografija na poziciji 0; ostale zadržavaju relativni redosljed. */
export async function setCover(db: Db, actorId: string | null, propertyId: string, imageId: string): Promise<PhotoResult> {
  return db.transaction(async (t) => {
    const p = await lockProperty(t, propertyId);
    if (!p) return fail('not_found', 'Oglas ne postoji.');
    const current = await loadOrdered(t, propertyId);
    if (!current.some((c) => c.id === imageId)) return fail('not_found', 'Fotografija ne postoji.');
    if (current[0]?.id !== imageId) {
      await writeOrder(t, propertyId, [imageId, ...current.map((c) => c.id).filter((id) => id !== imageId)]);
      await t.update(property).set({ updatedAt: new Date() }).where(eq(property.id, propertyId));
      await audit(t, { action: 'property.cover_changed', actorId, entity: 'property', entityId: propertyId, details: { imageId } });
    }
    return { ok: true as const, id: propertyId, slugs: [p.slug] };
  });
}

/**
 * Briše fotografiju (red + audit u transakciji); vraća fajlove koje pozivalac briše TEK poslije commita (`removeFiles`).
 * Posljednja fotografija OBJAVLJENOG oglasa se ne briše: objavljen oglas bez fotografije krši uslov objave, a provjera
 * je pod istim zaključanim redom oglasa kao i objava i druga brisanja, pa ni paralelni zahtjevi ne mogu isprazniti oglas.
 */
export async function deletePhoto(db: Db, actorId: string | null, propertyId: string, imageId: string): Promise<PhotoResult<{ files: PhotoFile[] }>> {
  return db.transaction(async (t) => {
    const p = await lockProperty(t, propertyId);
    if (!p) return fail('not_found', 'Oglas ne postoji.');
    const current = await loadOrdered(t, propertyId);
    const target = current.find((c) => c.id === imageId);
    if (!target) return fail('not_found', 'Fotografija ne postoji.');
    if (p.publication === 'published' && current.length <= 1) {
      return fail('last_photo', 'Objavljen oglas mora imati najmanje jednu fotografiju. Dodajte drugu prije brisanja ove ili arhivirajte oglas.');
    }
    await t.delete(propertyImage).where(eq(propertyImage.id, imageId));
    await writeOrder(t, propertyId, current.filter((c) => c.id !== imageId).map((c) => c.id));
    await t.update(property).set({ updatedAt: new Date() }).where(eq(property.id, propertyId));
    await audit(t, { action: 'property.photo_deleted', actorId, entity: 'property', entityId: propertyId, details: { imageId, wasCover: current[0]?.id === imageId } });
    return { ok: true as const, id: propertyId, slugs: [p.slug], files: filesOf(target.storageKey, target.width) };
  });
}

/** Brisanje fajlova poslije commita. Neuspjeh ne poništava izmjenu: bilježi se (audit + log), a `orphans.mjs` ih čisti. */
export async function removeFiles(db: Db, actorId: string | null, propertyId: string, files: PhotoFile[], remove: (key: string, widths: readonly number[]) => Promise<void> = deleteVariants): Promise<boolean> {
  const byKey = new Map<string, number[]>();
  for (const f of files) byKey.set(f.key, [...(byKey.get(f.key) ?? []), f.width]);
  let ok = true;
  for (const [key, widths] of byKey) {
    try {
      await remove(key, widths);
    } catch (e) {
      ok = false;
      console.error('Brisanje fajlova fotografije nije uspjelo (ostaju kao orphan):', e instanceof Error ? e.message : String(e));
    }
  }
  if (!ok) await audit(db, { action: 'property.photo_files_cleanup_failed', actorId, entity: 'property', entityId: propertyId, details: { files: files.length } }).catch(() => {});
  return ok;
}
