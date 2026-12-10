import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { MAX_FEATURED, parsePropertyInput, publicationBlockers, slugify } from '@/lib/admin/property-input';
import { addPhoto, deletePhoto, listPhotos, MAX_PHOTOS, precheckUpload, removeFiles, type PhotoFile } from '@/lib/server/admin-photos';
import { createProperty, setFeatured, setPublication, type Db } from '@/lib/server/admin-properties';
import { audit } from '@/lib/server/audit';
import { invalidateProperties } from '@/lib/server/cache-tags';
import { ImageError, processImage } from '@/lib/server/images';
import type { AmenityId, Furnishing, PropertyKind, Structure } from '@/lib/properties/types';
import { cityIds } from './locations';

// Uvoz stvarnih oglasa iz skripte (stanovi). Sve ide kroz iste servise kao admin forma: ista zod šema, ista pravila objave,
// isti pipeline fotografija (processImage + addPhoto), isti audit i ista pravila o istaknutim (najviše 6).
// Idempotentnost: ključ je naziv foldera, uključen u slug; fotografije imaju deterministički uploadId (isti fajl = isti ključ
// u storage-u, UNIQUE), pa ponovno pokretanje ne pravi duplikate. Postojeći oglas se ne prepisuje (admin izmjene ostaju).

/** Podaci jednog stana iz manifesta (samo javno-bezbjedna polja; nikad adresa, vlasnik ni telefon). */
export interface ImportSpec {
  /** Naziv foldera; ključ idempotentnosti. */
  folder: string;
  title: string;
  summary: string;
  description: string[];
  kind: PropertyKind;
  structure?: Structure;
  district: string;
  /** Mjesečna cijena u eurima. */
  priceEur: number;
  area: number;
  terraceArea?: number;
  bedrooms?: number;
  bathrooms?: number;
  floor?: number;
  totalFloors?: number;
  furnishing?: Furnishing;
  heating?: string;
  orientation?: string;
  parkingSpaces?: number;
  distanceToCenterM?: number;
  amenities: AmenityId[];
}

export interface ImportItem {
  spec: ImportSpec;
  city: string;
  /** Apsolutne putanje, naslovna prva. */
  photoFiles: string[];
  featured: boolean;
  /** Razlozi koji su već poznati prije obrade (npr. neispravan redoslijed fotografija). */
  preReasons?: string[];
}

export type ImportStatus = 'published' | 'draft' | 'archived' | 'rejected';
export interface PhotoIssue {
  file: string;
  code: string;
  message: string;
}
export interface ItemReport {
  folder: string;
  slug: string;
  status: ImportStatus;
  existed: boolean;
  reasons: string[];
  photosAdded: number;
  photosExisting: number;
  photoIssues: PhotoIssue[];
  featured: boolean;
}
export interface ImportReport {
  apply: boolean;
  items: ItemReport[];
  cacheInvalidated: boolean | null;
  cacheWarning?: string;
}

export interface ImportOptions {
  apply: boolean;
  /** Default: `invalidateProperties` (isti keš tagovi kao admin mutacije). */
  invalidate?: (slugs: string[]) => void;
}

export const slugFor = (spec: Pick<ImportSpec, 'title' | 'folder'>): string => `${slugify(spec.title).slice(0, 100).replace(/-+$/, '')}-${spec.folder.toLowerCase()}`;

/** Deterministički UUID iz (slug, ime fajla): ponovljen uvoz daje isti storage ključ, pa nema duplikata. */
export function uploadIdFor(slug: string, file: string): string {
  const h = createHash('sha256').update(`${slug}/${path.basename(file)}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function rawInput(item: ImportItem): Record<string, unknown> {
  const s = item.spec;
  return {
    title: s.title,
    summary: s.summary,
    description: s.description,
    slug: slugFor(s),
    transaction: 'rent',
    kind: s.kind,
    structure: s.structure,
    city: item.city,
    district: s.district,
    price: s.priceEur,
    area: s.area,
    terraceArea: s.terraceArea,
    bedrooms: s.bedrooms,
    bathrooms: s.bathrooms,
    floor: s.floor,
    totalFloors: s.totalFloors,
    furnishing: s.furnishing,
    heating: s.heating,
    orientation: s.orientation,
    parkingSpaces: s.parkingSpaces,
    distanceToCenterM: s.distanceToCenterM,
    amenities: s.amenities,
  };
}

const FIELD_NAMES: Record<string, string> = { structure: 'struktura (broj soba)', title: 'naslov', summary: 'sažetak', city: 'grad', area: 'površina', kind: 'tip', transaction: 'vrsta ponude' };

export async function importStanovi(db: Db, items: ImportItem[], options: ImportOptions): Promise<ImportReport> {
  const featuredWanted = items.filter((i) => i.featured);
  if (featuredWanted.length > MAX_FEATURED) throw new Error(`Traženo je ${featuredWanted.length} istaknutih; najviše ${MAX_FEATURED}.`);
  const keys = items.map((i) => i.spec.folder);
  if (new Set(keys).size !== keys.length) throw new Error('Nazivi foldera nisu jedinstveni.');

  const report: ImportReport = { apply: options.apply, items: [], cacheInvalidated: null };
  const touched = new Set<string>();

  for (const item of items) {
    const r = await importOne(db, item, options.apply);
    report.items.push(r.report);
    if (r.touched) touched.add(r.report.slug);
  }

  if (options.apply) {
    const slugs = [...touched];
    const counts = {
      items: report.items.length,
      published: report.items.filter((i) => i.status === 'published').length,
      drafts: report.items.filter((i) => i.status === 'draft').length,
      rejected: report.items.filter((i) => i.status === 'rejected').length,
      photos: report.items.reduce((n, i) => n + i.photosAdded, 0),
    };
    await audit(db, { action: 'property.imported', actorId: null, entity: 'property', details: counts });
    if (slugs.length) {
      try {
        (options.invalidate ?? invalidateProperties)(slugs);
        report.cacheInvalidated = true;
      } catch (e) {
        report.cacheInvalidated = false;
        report.cacheWarning = e instanceof Error ? e.message : String(e);
        console.error('Invalidacija keša nije uspjela:', report.cacheWarning);
        await audit(db, { action: 'property.cache_invalidation_failed', actorId: null, entity: 'property', details: { slugs: slugs.length } }).catch(() => {});
      }
    }
  }
  return report;
}

async function importOne(db: Db, item: ImportItem, apply: boolean): Promise<{ report: ItemReport; touched: boolean }> {
  const slug = slugFor(item.spec);
  const report: ItemReport = { folder: item.spec.folder, slug, status: 'draft', existed: false, reasons: [...(item.preReasons ?? [])], photosAdded: 0, photosExisting: 0, photoIssues: [], featured: false };

  const parsed = parsePropertyInput(rawInput(item), { cities: cityIds, agents: [] });
  if (!parsed.ok) {
    // Obavezno polje nedostaje ili je neispravno: ni nacrt se ne može sačuvati bez izmišljanja podatka.
    report.status = 'rejected';
    report.reasons.push(...Object.entries(parsed.errors).map(([k, m]) => `${FIELD_NAMES[k] ?? k}: ${m}`));
    return { report, touched: false };
  }

  const [existing] = await db.select({ id: schema.property.id, publication: schema.property.publication, featured: schema.property.featured }).from(schema.property).where(eq(schema.property.slug, slug)).limit(1);
  report.existed = existing !== undefined;
  let id = existing?.id;
  let publication: 'draft' | 'published' | 'archived' = existing?.publication ?? 'draft';
  let touched = false;

  if (!existing && apply) {
    const created = await createProperty(db, null, parsed.value);
    if (!created.ok) {
      report.status = 'rejected';
      report.reasons.push(created.message);
      return { report, touched: false };
    }
    id = created.id;
    touched = true;
  }

  // Fotografije, redom (naslovna prva). Greška jedne fotografije ne obara ostale.
  let photoCount = 0;
  const files = item.photoFiles.slice(0, MAX_PHOTOS);
  if (item.photoFiles.length > MAX_PHOTOS) report.photoIssues.push({ file: '(višak)', code: 'photo_limit', message: `Samo prvih ${MAX_PHOTOS} fotografija se uvozi.` });
  for (const file of files) {
    const name = path.basename(file);
    try {
      const uploadId = uploadIdFor(slug, file);
      if (id) {
        const pre = await precheckUpload(db, id, uploadId);
        if (pre.status === 'duplicate') {
          report.photosExisting++;
          photoCount++;
          continue;
        }
        if (pre.status === 'photo_limit') {
          report.photoIssues.push({ file: name, code: 'photo_limit', message: `Oglas ima najviše ${MAX_PHOTOS} fotografija.` });
          continue;
        }
      }
      const processed = await processImage(await readFile(file)); // isti limiti kao upload iz admina; HEIC se odbija
      if (apply && id) {
        const added = await addPhoto(db, null, id, uploadId, processed);
        if (!added.ok) {
          report.photoIssues.push({ file: name, code: added.code, message: added.message });
          continue;
        }
        if (added.duplicate) report.photosExisting++;
        else {
          report.photosAdded++;
          touched = true;
        }
      } else {
        report.photosAdded++; // dry-run: fotografija bi bila upisana
      }
      photoCount++;
    } catch (e) {
      if (e instanceof ImageError) report.photoIssues.push({ file: name, code: e.code, message: e.message });
      else report.photoIssues.push({ file: name, code: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }

  // Objava samo ako stan prolazi ista pravila kao admin (publicationBlockers) i ima bar jednu fotografiju.
  const blockers = publicationBlockers({ title: parsed.value.title, kind: parsed.value.kind, transaction: parsed.value.transaction, city: parsed.value.city, area: parsed.value.area, imageCount: photoCount });
  if (publication === 'draft') {
    if (blockers.length > 0) report.reasons.push(...blockers);
    else if (!apply) publication = 'published'; // dry-run: bilo bi objavljeno
    else if (id) {
      const done = await setPublication(db, null, id, 'published');
      if (done.ok) {
        publication = 'published';
        touched = true;
      } else report.reasons.push(done.message);
    }
  }
  report.status = publication;
  if (publication === 'archived') report.reasons.push('Oglas je arhiviran u adminu; uvoz ga ne mijenja.');

  // Istaknuti: samo objavljeni, ukupno najviše 6 (provjerava servis uz zaključavanje).
  if (item.featured) {
    if (publication !== 'published') report.reasons.push('Istaknuti se može samo objavljen oglas.');
    else if (existing?.featured) report.featured = true;
    else if (!apply) report.featured = true;
    else if (id) {
      const f = await setFeatured(db, null, id, true);
      if (f.ok) {
        report.featured = true;
        touched = true;
      } else report.reasons.push(`Nije istaknut: ${f.message}`);
    }
  }
  return { report, touched };
}

// ---- Zamjena fotografija jednog stana ---------------------------------------------------------------------------
export interface ReplaceReport {
  apply: boolean;
  folder: string;
  slug: string;
  ok: boolean;
  reasons: string[];
  removed: number;
  added: number;
  photoIssues: PhotoIssue[];
  cacheInvalidated: boolean | null;
  cacheWarning?: string;
}

/**
 * Zamjenjuje SVE fotografije postojećeg oglasa novim iz foldera. Redoslijed koraka čuva oglas ispravnim u svakom trenutku:
 * 1) sve nove se obrade PRIJE ikakve izmjene (ako nijedna ne prođe, ništa se ne dira); 2) nove se dodaju (slučajan uploadId,
 * jer deterministički ključ bi se poklopio sa starima); 3) stare se brišu iz baze (objavljen oglas nikad ne ostaje bez fotografije);
 * 4) fajlovi starih se brišu TEK poslije commita (`removeFiles`); 5) invalidacija keša.
 */
export async function replacePhotos(db: Db, item: ImportItem, options: ImportOptions): Promise<ReplaceReport> {
  const slug = slugFor(item.spec);
  const report: ReplaceReport = { apply: options.apply, folder: item.spec.folder, slug, ok: false, reasons: [...(item.preReasons ?? [])], removed: 0, added: 0, photoIssues: [], cacheInvalidated: null };
  const [prop] = await db.select({ id: schema.property.id }).from(schema.property).where(eq(schema.property.slug, slug)).limit(1);
  if (!prop) report.reasons.push('Oglas ne postoji; najprije pokrenite uvoz.');
  if (item.photoFiles.length === 0) report.reasons.push('Nema fotografija za zamjenu.');
  if (!prop || item.photoFiles.length === 0) return report;

  const ready: { name: string; processed: Awaited<ReturnType<typeof processImage>> }[] = [];
  for (const file of item.photoFiles.slice(0, MAX_PHOTOS)) {
    const name = path.basename(file);
    try {
      ready.push({ name, processed: await processImage(await readFile(file)) });
    } catch (e) {
      report.photoIssues.push({ file: name, code: e instanceof ImageError ? e.code : 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }
  if (ready.length === 0) {
    report.reasons.push('Nijedna nova fotografija nije prošla obradu; postojeće su ostale.');
    return report;
  }
  const old = await listPhotos(db, prop.id);
  if (!options.apply) {
    report.ok = true;
    report.added = ready.length;
    report.removed = old.length;
    return report;
  }

  for (const r of ready) {
    const added = await addPhoto(db, null, prop.id, randomUUID(), r.processed);
    if (added.ok) report.added++;
    else report.photoIssues.push({ file: r.name, code: added.code, message: added.message });
  }
  if (report.added === 0) {
    report.reasons.push('Nova fotografija nije upisana; postojeće su ostale.');
    return report;
  }
  const files: PhotoFile[] = [];
  for (const o of old) {
    const del = await deletePhoto(db, null, prop.id, o.id);
    if (del.ok) {
      report.removed++;
      files.push(...del.files);
    } else report.reasons.push(`Stara fotografija nije obrisana: ${del.message}`);
  }
  await removeFiles(db, null, prop.id, files); // tek poslije commita brisanja iz baze
  report.ok = true;
  try {
    (options.invalidate ?? invalidateProperties)([slug]);
    report.cacheInvalidated = true;
  } catch (e) {
    report.cacheInvalidated = false;
    report.cacheWarning = e instanceof Error ? e.message : String(e);
    console.error('Invalidacija keša nije uspjela:', report.cacheWarning);
    await audit(db, { action: 'property.cache_invalidation_failed', actorId: null, entity: 'property', entityId: prop.id }).catch(() => {});
  }
  return report;
}
