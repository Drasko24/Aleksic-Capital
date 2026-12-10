import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, asc, count, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import {
  availabilityAllowed,
  canTransition,
  MAX_FEATURED,
  publicationBlockers,
  slugify,
  type AVAILABILITIES,
  type Publication,
  type PropertyInput,
} from '@/lib/admin/property-input';
import { variantWidths } from '@/lib/media';
import { audit, type AuditAction } from './audit';

// Admin CRUD nad oglasima (plan §6). SVAKA mutacija: provjera + upis + audit zapis u ISTOJ DB transakciji; invalidacija
// keša se NE radi ovdje nego u admin-mutation.ts, tek poslije uspješnog commita. Funkcije primaju `db` (testabilno nad
// *_test bazom) i `actorId`; autorizaciju radi omotač Server Actiona, ne ovaj sloj.
export type Db = PostgresJsDatabase<typeof schema>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
const { property, propertyImage } = schema;

export type FailureCode = 'not_found' | 'conflict' | 'transition' | 'gate' | 'featured_limit' | 'not_draft' | 'slug_locked' | 'availability' | 'not_published' | 'photo_limit' | 'last_photo' | 'order_mismatch';
export interface Failure {
  ok: false;
  code: FailureCode;
  message: string;
  errors?: Record<string, string>;
}
export interface Success {
  ok: true;
  id: string;
  /** Slugovi čiji keš treba istaći (stari i novi pri promjeni sluga). */
  slugs: string[];
  /** Fajlovi koje pozivalac briše TEK poslije commita (brisanje nacrta uklanja i njegove fotografije). */
  files?: Array<{ key: string; width: number }>;
}
export type MutationResult = Success | Failure;
const fail = (code: FailureCode, message: string, errors?: Record<string, string>): Failure => ({ ok: false, code, message, errors });

const euroToCents = (eur: number | undefined) => (eur === undefined ? null : eur * 100);

function toRow(input: PropertyInput) {
  return {
    reference: input.reference ?? null,
    transaction: input.transaction,
    kind: input.kind,
    structure: input.structure,
    title: input.title,
    summary: input.summary,
    description: input.description,
    priceCents: euroToCents(input.price),
    priceNegotiable: input.priceNegotiable,
    depositCents: euroToCents(input.deposit),
    city: input.city,
    district: input.district ?? null,
    locationNote: input.locationNote ?? null,
    distanceToCenterM: input.distanceToCenterM ?? null,
    area: input.area,
    terraceArea: input.terraceArea ?? null,
    bedrooms: input.bedrooms ?? null,
    bathrooms: input.bathrooms ?? null,
    floor: input.floor ?? null,
    totalFloors: input.totalFloors ?? null,
    yearBuilt: input.yearBuilt ?? null,
    furnishing: input.furnishing ?? null,
    heating: input.heating ?? null,
    orientation: input.orientation ?? null,
    joinery: input.joinery ?? null,
    energyClass: input.energyClass ?? null,
    parkingSpaces: input.parkingSpaces ?? null,
    availableFrom: input.availableFrom ?? null,
    minimumLeaseMonths: input.minimumLeaseMonths ?? null,
    amenities: input.amenities,
    agentSlug: input.agentSlug ?? null,
  } satisfies Partial<typeof property.$inferInsert>;
}

/** Polja čija se vrijednost promijenila (samo imena; vrijednosti ne idu u audit). */
function changedFields(before: typeof property.$inferSelect, after: ReturnType<typeof toRow>): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(after)) {
    const old = (before as Record<string, unknown>)[key];
    if (JSON.stringify(old ?? null) !== JSON.stringify(value ?? null)) out.push(key);
  }
  return out;
}

/** Postgres greška u poruku za formu: nikad 500 zbog unosa (jedinstvenost, CHECK). */
function dbFailure(e: unknown): Failure | null {
  const err = e as { code?: string; constraint_name?: string; message?: string; cause?: { code?: string; constraint_name?: string } };
  const code = err.code ?? err.cause?.code;
  const constraint = err.constraint_name ?? err.cause?.constraint_name ?? '';
  if (code === '23505') {
    if (/slug/.test(constraint)) return fail('conflict', 'Slug je već zauzet.', { slug: 'Slug je već zauzet.' });
    if (/reference/.test(constraint)) return fail('conflict', 'Referentni broj već postoji.', { reference: 'Referentni broj već postoji.' });
    return fail('conflict', 'Vrijednost koja mora biti jedinstvena već postoji.');
  }
  if (code === '23514') return fail('conflict', 'Unesene vrijednosti nisu u dozvoljenom opsegu.');
  if (code === '22003' || code === '22001') return fail('conflict', 'Unesena vrijednost je prevelika.');
  if (code === '22021' || code === '22P05') return fail('conflict', 'Tekst sadrži nedozvoljen znak.');
  return null;
}

/** Izvršava transakciju; poznate DB greške (unos) pretvara u Failure, ostalo se propagira. */
async function tx<T extends MutationResult>(db: Db, work: (t: Tx) => Promise<T>): Promise<T | Failure> {
  try {
    return await db.transaction(work);
  } catch (e) {
    const f = dbFailure(e);
    if (f) return f;
    throw e;
  }
}

async function lockProperty(t: Tx, id: string) {
  const [row] = await t.select().from(property).where(eq(property.id, id)).for('update');
  return row ?? null;
}

const log = (t: Tx, actorId: string | null, action: AuditAction, id: string, details: Record<string, unknown>) =>
  audit(t, { action, actorId, entity: 'property', entityId: id, details });

// ---- Kreiranje -----------------------------------------------------------------------------------------------------------
async function freeSlug(t: Tx, base: string): Promise<string> {
  const rows = await t.select({ slug: property.slug }).from(property).where(ilike(property.slug, `${base.replace(/[%_\\]/g, '\\$&')}%`));
  const taken = new Set(rows.map((r) => r.slug));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base.slice(0, 110)}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export async function createProperty(db: Db, actorId: string | null, input: PropertyInput): Promise<MutationResult> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const id = randomUUID();
    const result = await tx(db, async (t): Promise<MutationResult> => {
      const explicit = input.slug !== undefined;
      // Automatski slug: prvi pokušaj je prvi slobodan sufiks; poslije izgubljene utrke (paralelno kreiranje istog
      // naslova) slučajni sufiks razbija „stampedo“.
      const base = slugify(input.title);
      const slug = explicit ? input.slug! : attempt === 0 ? await freeSlug(t, base) : `${base.slice(0, 110)}-${randomUUID().slice(0, 6)}`;
      const rows = await t
        .insert(property)
        .values({ id, slug, isDemo: false, publication: 'draft', availability: 'available', featured: false, slugLocked: false, ...toRow(input) })
        .onConflictDoNothing()
        .returning({ id: property.id });
      if (rows.length === 0) {
        // Dijagnoza sukoba: šifra (bez obzira na slovo) → slug → inače je utrka na automatskom slugu pa se ponavlja.
        if (input.reference) {
          const [byRef] = await t.select({ id: property.id }).from(property).where(sql`lower(${property.reference}) = lower(${input.reference})`).limit(1);
          if (byRef) return fail('conflict', 'Referentni broj već postoji.', { reference: 'Referentni broj već postoji.' });
        }
        const [bySlug] = await t.select({ id: property.id }).from(property).where(eq(property.slug, slug)).limit(1);
        if (bySlug && explicit) return fail('conflict', 'Slug je već zauzet.', { slug: 'Slug je već zauzet.' });
        return fail('conflict', 'retry');
      }
      await log(t, actorId, 'property.created', id, { title: input.title.slice(0, 80), transaction: input.transaction });
      return { ok: true, id, slugs: [slug] };
    });
    if (result.ok || result.message !== 'retry') return result;
  }
  return fail('conflict', 'Adresu oglasa nije moguće dodijeliti, pokušajte ponovo.');
}

// ---- Izmjena -------------------------------------------------------------------------------------------------------------
export async function updateProperty(db: Db, actorId: string | null, id: string, input: PropertyInput): Promise<MutationResult> {
  return tx(db, async (t): Promise<MutationResult> => {
    const before = await lockProperty(t, id);
    if (!before) return fail('not_found', 'Oglas ne postoji.');
    if (!availabilityAllowed(input.transaction, before.availability)) {
      return fail('availability', 'Vrsta ponude se ne slaže sa dostupnošću (prodato/izdato). Najprije promijenite dostupnost.', { transaction: 'Ne slaže se sa dostupnošću.' });
    }
    let slug = before.slug;
    if (input.slug !== undefined && input.slug !== before.slug) {
      if (before.slugLocked) return fail('slug_locked', 'Slug se ne mijenja poslije prve objave.', { slug: 'Slug je zaključan poslije prve objave.' });
      slug = input.slug;
    }
    const row = toRow(input);
    const fields = changedFields(before, row);
    if (slug !== before.slug) fields.push('slug');
    await t
      .update(property)
      .set({ ...row, slug, updatedAt: new Date() })
      .where(eq(property.id, id));
    await log(t, actorId, 'property.updated', id, { fields: fields.join(',') || 'none', count: fields.length });
    return { ok: true, id, slugs: [...new Set([before.slug, slug])] };
  });
}

// ---- Status objave -------------------------------------------------------------------------------------------------------
export async function setPublication(db: Db, actorId: string | null, id: string, to: Exclude<Publication, 'draft'>): Promise<MutationResult> {
  return tx(db, async (t): Promise<MutationResult> => {
    const before = await lockProperty(t, id);
    if (!before) return fail('not_found', 'Oglas ne postoji.');
    if (!canTransition(before.publication, to)) return fail('transition', 'Ova promjena statusa nije dozvoljena.');
    if (to === 'published') {
      // Uslovi objave se provjeravaju OVDJE (server), ne samo kroz onemogućeno dugme.
      const [{ n } = { n: 0 }] = await t.select({ n: count() }).from(propertyImage).where(eq(propertyImage.propertyId, id));
      const blockers = publicationBlockers({ title: before.title, kind: before.kind, transaction: before.transaction, city: before.city, area: before.area, imageCount: n });
      if (blockers.length) return fail('gate', blockers.join(' '));
      await t
        .update(property)
        .set({ publication: 'published', publishedAt: before.publishedAt ?? new Date(), slugLocked: true, updatedAt: new Date() })
        .where(eq(property.id, id));
      await log(t, actorId, 'property.published', id, { from: before.publication });
    } else {
      // Arhiviran oglas ne može biti istaknut (property_featured_check).
      await t.update(property).set({ publication: 'archived', featured: false, updatedAt: new Date() }).where(eq(property.id, id));
      await log(t, actorId, 'property.archived', id, { from: before.publication, wasFeatured: before.featured });
    }
    return { ok: true, id, slugs: [before.slug] };
  });
}

export async function setAvailability(db: Db, actorId: string | null, id: string, to: (typeof AVAILABILITIES)[number]): Promise<MutationResult> {
  return tx(db, async (t): Promise<MutationResult> => {
    const before = await lockProperty(t, id);
    if (!before) return fail('not_found', 'Oglas ne postoji.');
    if (!availabilityAllowed(before.transaction, to)) {
      return fail('availability', to === 'sold' ? '„Prodato“ je moguće samo za prodaju.' : '„Izdato“ je moguće samo za izdavanje.');
    }
    await t.update(property).set({ availability: to, updatedAt: new Date() }).where(eq(property.id, id));
    await log(t, actorId, 'property.availability_changed', id, { from: before.availability, to });
    return { ok: true, id, slugs: [before.slug] };
  });
}

// ---- Istaknuti (najviše 6, i pri konkurentnim zahtjevima) -------------------------------------------------------------------
/** Ključ advisory lock-a: serijalizuje SVE promjene istaknutih (provjera broja + upis), pa dva paralelna zahtjeva ne mogu probiti granicu. */
const FEATURED_LOCK = sql`pg_advisory_xact_lock(hashtext('ac:featured-limit'))`;

export async function setFeatured(db: Db, actorId: string | null, id: string, featured: boolean): Promise<MutationResult> {
  return tx(db, async (t): Promise<MutationResult> => {
    await t.execute(sql`SELECT ${FEATURED_LOCK}`);
    const before = await lockProperty(t, id);
    if (!before) return fail('not_found', 'Oglas ne postoji.');
    if (featured && before.publication !== 'published') return fail('not_published', 'Istaknuti mogu biti samo objavljeni oglasi.');
    if (featured && !before.featured) {
      const [{ n } = { n: 0 }] = await t.select({ n: count() }).from(property).where(eq(property.featured, true));
      if (n >= MAX_FEATURED) return fail('featured_limit', `Najviše ${MAX_FEATURED} oglasa može biti istaknuto. Najprije uklonite istaknuti oglas.`);
    }
    await t.update(property).set({ featured, updatedAt: new Date() }).where(eq(property.id, id));
    await log(t, actorId, 'property.featured_changed', id, { featured });
    return { ok: true, id, slugs: [before.slug] };
  });
}

// ---- Brisanje (samo draft) -----------------------------------------------------------------------------------------------
export async function deleteDraft(db: Db, actorId: string | null, id: string): Promise<MutationResult> {
  return tx(db, async (t): Promise<MutationResult> => {
    const before = await lockProperty(t, id);
    if (!before) return fail('not_found', 'Oglas ne postoji.');
    if (before.publication !== 'draft') return fail('not_draft', 'Trajno se mogu obrisati samo nacrti. Objavljeni oglas se arhivira.');
    const images = await t.select({ key: propertyImage.storageKey, width: propertyImage.width }).from(propertyImage).where(eq(propertyImage.propertyId, id));
    await t.delete(property).where(eq(property.id, id));
    await log(t, actorId, 'property.deleted', id, { title: before.title.slice(0, 80), photos: images.length });
    return { ok: true, id, slugs: [before.slug], files: images.flatMap((i) => variantWidths(i.width).map((width) => ({ key: i.key, width }))) };
  });
}

// ---- Čitanje (admin, bez keša) -----------------------------------------------------------------------------------------------
export const PAGE_SIZE = 20;

export interface AdminListQuery {
  q?: string;
  publication?: Publication;
  transaction?: 'sale' | 'rent';
  availability?: (typeof AVAILABILITIES)[number];
  featured?: boolean;
  page?: number;
}

export async function listAdminProperties(db: Db, query: AdminListQuery) {
  const conds: SQL[] = [];
  const q = query.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
    conds.push(or(ilike(property.title, like), ilike(property.slug, like), ilike(property.reference, like), ilike(property.city, like), eq(property.id, q))!);
  }
  if (query.publication) conds.push(eq(property.publication, query.publication));
  if (query.transaction) conds.push(eq(property.transaction, query.transaction));
  if (query.availability) conds.push(eq(property.availability, query.availability));
  if (query.featured !== undefined) conds.push(eq(property.featured, query.featured));
  const where = conds.length ? and(...conds) : undefined;
  const page = Math.max(1, Math.floor(query.page ?? 1));
  const [{ total } = { total: 0 }] = await db.select({ total: count() }).from(property).where(where);
  const rows = await db
    .select({
      id: property.id,
      slug: property.slug,
      title: property.title,
      city: property.city,
      transaction: property.transaction,
      publication: property.publication,
      availability: property.availability,
      featured: property.featured,
      isDemo: property.isDemo,
      priceCents: property.priceCents,
      updatedAt: property.updatedAt,
      imageCount: sql<number>`(SELECT count(*)::int FROM property_image i WHERE i.property_id = property.id)`,
    })
    .from(property)
    .where(where)
    .orderBy(desc(property.updatedAt), asc(property.id))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function getAdminProperty(db: Db, id: string) {
  const [row] = await db.select().from(property).where(eq(property.id, id)).limit(1);
  if (!row) return null;
  const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(propertyImage).where(eq(propertyImage.propertyId, id));
  const [{ f } = { f: 0 }] = await db.select({ f: count() }).from(property).where(eq(property.featured, true));
  return { row, imageCount: n, featuredCount: f, blockers: publicationBlockers({ title: row.title, kind: row.kind, transaction: row.transaction, city: row.city, area: row.area, imageCount: n }) };
}
