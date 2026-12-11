// Faza 6: servis fotografija nad *_test bazom i pravim fajlovima u privremenom UPLOADS_DIR.
// Idempotentnost, limit 40 (i konkurentno), rollback (DB greška, djelimične varijante), redosljed/naslovna, brisanje
// (poslije commita, neuspjeh brisanja fajlova), posljednja fotografija objavljenog oglasa (i konkurentno), audit.
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import sharp from 'sharp';
import * as schema from '@/db/schema';
import { parsePropertyInput } from '@/lib/admin/property-input';
import { createProperty, deleteDraft, setPublication } from '@/lib/server/admin-properties';
import { addPhoto, deletePhoto, listPhotos, MAX_PHOTOS, precheckUpload, removeFiles, reorderPhotos, setCover } from '@/lib/server/admin-photos';
import { processImage, type ProcessedImage } from '@/lib/server/images';
import { deleteVariants, newStorageKeyFromUpload, saveVariants } from '@/lib/server/storage';
import { testUrls } from '../db/guard';

const urls = testUrls();
const owner = postgres(urls.owner, { max: 1, connect_timeout: 5, onnotice: () => {} });
const app = postgres(urls.app, { max: 16, connect_timeout: 5, onnotice: () => {} });
const db = drizzle(app, { schema });
const ACTOR = 'p6-actor';
const TITLE = 'P6foto';
let root: string;
let img: ProcessedImage; // 1500×1000 → varijante 480, 640, 960, 1440
const uuid = () => crypto.randomUUID();

const ctx = { cities: ['tivat'], agents: [] as string[] };
async function mk(title = TITLE) {
  const parsed = parsePropertyInput({ title, summary: 'Probni sažetak oglasa.', description: ['Opis.'], transaction: 'sale', kind: 'apartment', structure: 'studio', city: 'tivat', area: '40', amenities: [] }, ctx);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  const r = await createProperty(db, ACTOR, parsed.value);
  if (!r.ok) throw new Error(r.message);
  return r.id;
}
const rows = (id: string) => owner`SELECT id, storage_key, position FROM property_image WHERE property_id = ${id} ORDER BY position`;
const auditActions = async (id: string) => (await owner`SELECT action FROM audit_log WHERE entity = 'property' AND entity_id = ${id} ORDER BY id`).map((r) => r.action as string);
const filesOn = async (id: string) => {
  try {
    return (await readdir(path.join(root, 'properties', id))).sort();
  } catch {
    return [];
  }
};
const add = (id: string, uploadId = uuid()) => addPhoto(db, ACTOR, id, uploadId, img);
const addOk = async (id: string) => {
  const r = await add(id);
  if (!r.ok) throw new Error(r.message);
  return r;
};

async function clean() {
  await owner`DELETE FROM audit_log WHERE actor_id = ${ACTOR}`;
  await owner`DELETE FROM property WHERE title LIKE ${TITLE + '%'}`;
}

beforeAll(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'ac-p6-'));
  process.env.UPLOADS_DIR = root;
  await clean();
  const jpeg = await sharp({ create: { width: 1500, height: 1000, channels: 3, background: { r: 120, g: 90, b: 60 } } }).jpeg().toBuffer();
  img = await processImage(jpeg);
});
afterAll(async () => {
  await clean();
  await owner.end();
  await app.end();
  rmSync(root, { recursive: true, force: true });
});

describe('dodavanje i idempotentnost', () => {
  it('dodaje fotografije redom (pozicije 0,1,2), upisuje sve varijante i audit u istoj transakciji', async () => {
    const id = await mk();
    const a = await addOk(id);
    const b = await addOk(id);
    expect([a.position, b.position, a.duplicate]).toEqual([0, 1, false]);
    expect((await filesOn(id)).length).toBe(8); // 2 fotografije × 4 širine
    expect(await auditActions(id)).toEqual(['property.created', 'property.photo_added', 'property.photo_added']);
  });

  it('ponovljen zahtjev (isti uploadId, izgubljen odgovor) ne pravi duplikat; ni konkurentno', async () => {
    const id = await mk();
    const uploadId = uuid();
    const first = await add(id, uploadId);
    const again = await add(id, uploadId);
    expect(first.ok && again.ok).toBe(true);
    if (first.ok && again.ok) {
      expect(again.duplicate).toBe(true);
      expect(again.id).toBe(first.id);
    }
    const parallel = await Promise.all(Array.from({ length: 6 }, () => add(id, uploadId)));
    expect(parallel.every((r) => r.ok)).toBe(true);
    expect(await rows(id)).toHaveLength(1);
    expect((await filesOn(id)).length).toBe(4); // duplikati ne ostavljaju ni fajlove ni brišu postojeće
    expect((await precheckUpload(db, id, uploadId)).status).toBe('duplicate');
    expect(await auditActions(id)).toEqual(['property.created', 'property.photo_added']); // duplikat nije nova mutacija
  });

  it('nepostojeći oglas: not_found i nema fajlova (rollback uploada)', async () => {
    const r = await add('p6-ne-postoji');
    expect(r).toMatchObject({ ok: false, code: 'not_found' });
    expect(await filesOn('p6-ne-postoji')).toEqual([]);
    expect((await precheckUpload(db, 'p6-ne-postoji', uuid())).status).toBe('not_found');
  });
});

describe('limit od 40 fotografija', () => {
  it('konkurentno prekoračenje: tačno toliko prođe koliko ima mjesta; odbijeni ne ostavljaju fajlove', async () => {
    const id = await mk();
    for (let i = 0; i < MAX_PHOTOS - 3; i++) {
      await owner`INSERT INTO property_image (property_id, storage_key, width, height, alt, position) VALUES (${id}, ${newStorageKeyFromUpload(id, uuid())}, 800, 600, 'x', ${i})`;
    }
    const results = await Promise.all(Array.from({ length: 10 }, () => add(id)));
    const ok = results.filter((r) => r.ok).length;
    expect(ok).toBe(3);
    expect(results.filter((r) => !r.ok && r.code === 'photo_limit')).toHaveLength(7);
    const all = await rows(id);
    expect(all).toHaveLength(MAX_PHOTOS);
    expect(all.map((r) => r.position)).toEqual(Array.from({ length: MAX_PHOTOS }, (_, i) => i)); // bez rupa i duplikata
    expect((await filesOn(id)).length).toBe(3 * 4); // samo fajlovi 3 prihvaćene (7 odbijenih očišćeno)
    expect((await precheckUpload(db, id, uuid())).status).toBe('photo_limit');
  });
});

describe('rollback', () => {
  it('pad upisa u bazu (CHECK) briše tek upisane varijante i propagira grešku', async () => {
    const id = await mk();
    await expect(addPhoto(db, ACTOR, id, uuid(), { ...img, width: 0 })).rejects.toThrow();
    expect(await filesOn(id)).toEqual([]);
    expect(await rows(id)).toHaveLength(0);
  });

  it('djelimično generisane varijante: pad drugog fajla briše prvi, baza ostaje prazna', async () => {
    const id = await mk();
    const uploadId = uuid();
    const key = newStorageKeyFromUpload(id, uploadId);
    mkdirSync(path.join(root, `${key}-960.webp`), { recursive: true }); // rename na direktorijum pada
    await expect(addPhoto(db, ACTOR, id, uploadId, img)).rejects.toThrow();
    expect((await filesOn(id)).filter((f) => f.endsWith('.webp') && !f.endsWith('-960.webp'))).toEqual([]);
    expect((await filesOn(id)).some((f) => f.endsWith('.tmp'))).toBe(false);
    expect(await rows(id)).toHaveLength(0);
  });

  it('saveVariants hook koji padne poslije prve varijante: rollback ne ostavlja ništa', async () => {
    const id = await mk();
    const failing = async (key: string, variants: ProcessedImage['variants']) => {
      await saveVariants(key, variants.slice(0, 1));
      throw new Error('disk pun');
    };
    await expect(addPhoto(db, ACTOR, id, uuid(), img, { save: failing })).rejects.toThrow('disk pun');
    expect(await rows(id)).toHaveLength(0);
    expect((await filesOn(id)).filter((f) => f.endsWith('.webp'))).toEqual([]); // servis čisti sve što je moglo nastati
  });
});

describe('redosljed i naslovna', () => {
  it('reorder: tačna permutacija; zastarjeli/nepotpun spisak se odbija; naslovna je pozicija 0; audit', async () => {
    const id = await mk();
    const ids = [(await addOk(id)).id, (await addOk(id)).id, (await addOk(id)).id];
    expect((await reorderPhotos(db, ACTOR, id, [ids[2]!, ids[0]!, ids[1]!])).ok).toBe(true);
    expect((await listPhotos(db, id)).map((p) => p.id)).toEqual([ids[2], ids[0], ids[1]]);
    expect(await reorderPhotos(db, ACTOR, id, [ids[0]!, ids[1]!])).toMatchObject({ ok: false, code: 'order_mismatch' });
    expect(await reorderPhotos(db, ACTOR, id, [ids[0]!, ids[0]!, ids[1]!])).toMatchObject({ ok: false, code: 'order_mismatch' });
    expect((await setCover(db, ACTOR, id, ids[1]!)).ok).toBe(true);
    expect((await listPhotos(db, id)).map((p) => p.id)).toEqual([ids[1], ids[2], ids[0]]); // ostale zadržavaju relativni redosljed
    expect(await setCover(db, ACTOR, id, uuid())).toMatchObject({ ok: false, code: 'not_found' });
    const actions = await auditActions(id);
    expect(actions).toContain('property.photos_reordered');
    expect(actions).toContain('property.cover_changed');
    expect((await rows(id)).map((r) => r.position)).toEqual([0, 1, 2]);
  });

  it('konkurentni reorderi ostavljaju valjan, neprekinut redosljed', async () => {
    const id = await mk();
    const ids = [(await addOk(id)).id, (await addOk(id)).id, (await addOk(id)).id, (await addOk(id)).id];
    const orders = [[...ids].reverse(), [ids[1]!, ids[0]!, ids[3]!, ids[2]!], [ids[2]!, ids[3]!, ids[0]!, ids[1]!]];
    await Promise.all(orders.flatMap((o) => [reorderPhotos(db, ACTOR, id, o), setCover(db, ACTOR, id, o[0]!)]));
    const final = await rows(id);
    expect(final.map((r) => r.position)).toEqual([0, 1, 2, 3]);
    expect(new Set(final.map((r) => r.id)).size).toBe(4);
  });
});

describe('brisanje', () => {
  it('briše red + audit u transakciji, zbija pozicije; fajlovi se brišu tek poslije (removeFiles)', async () => {
    const id = await mk();
    const [a, b, c] = [await addOk(id), await addOk(id), await addOk(id)];
    const r = await deletePhoto(db, ACTOR, id, b.id);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await rows(id)).map((x) => [x.id, x.position])).toEqual([[a.id, 0], [c.id, 1]]);
    expect(await filesOn(id)).toHaveLength(12); // commit je prošao, fajlovi još postoje
    expect(r.files).toHaveLength(4);
    expect(await removeFiles(db, ACTOR, id, r.files)).toBe(true);
    expect(await filesOn(id)).toHaveLength(8);
    expect(await auditActions(id)).toContain('property.photo_deleted');
  });

  it('neuspjelo brisanje fajlova poslije commita: baza ostaje obrisana, ishod false, audit zapis, fajlovi su orphan', async () => {
    const id = await mk();
    const a = await addOk(id);
    await addOk(id);
    const r = await deletePhoto(db, ACTOR, id, a.id);
    if (!r.ok) throw new Error('očekivan uspjeh');
    const ok = await removeFiles(db, ACTOR, id, r.files, async () => {
      throw new Error('EACCES');
    });
    expect(ok).toBe(false);
    expect(await rows(id)).toHaveLength(1);
    expect(await auditActions(id)).toContain('property.photo_files_cleanup_failed');
    expect(await filesOn(id)).toHaveLength(8); // fajlovi obrisane fotografije su ostali (orphan)
  });

  it('posljednja fotografija OBJAVLJENOG oglasa se ne briše; nacrta i arhiviranog da', async () => {
    const id = await mk();
    const only = await addOk(id);
    expect((await setPublication(db, ACTOR, id, 'published')).ok).toBe(true);
    expect(await deletePhoto(db, ACTOR, id, only.id)).toMatchObject({ ok: false, code: 'last_photo' });
    expect(await rows(id)).toHaveLength(1);
    const second = await addOk(id);
    expect((await deletePhoto(db, ACTOR, id, only.id)).ok).toBe(true); // ima druga
    expect(await deletePhoto(db, ACTOR, id, second.id)).toMatchObject({ ok: false, code: 'last_photo' });
    expect((await setPublication(db, ACTOR, id, 'archived')).ok).toBe(true);
    expect((await deletePhoto(db, ACTOR, id, second.id)).ok).toBe(true);

    const draft = await mk();
    const d = await addOk(draft);
    expect((await deletePhoto(db, ACTOR, draft, d.id)).ok).toBe(true);
  });

  it('konkurentna brisanja posljednje dvije fotografije objavljenog oglasa: tačno jedno uspije', async () => {
    for (let round = 0; round < 5; round++) {
      const id = await mk();
      const x = await addOk(id);
      const y = await addOk(id);
      await setPublication(db, ACTOR, id, 'published');
      const results = await Promise.all([deletePhoto(db, ACTOR, id, x.id), deletePhoto(db, ACTOR, id, y.id), deletePhoto(db, ACTOR, id, x.id), deletePhoto(db, ACTOR, id, y.id)]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await rows(id)).toHaveLength(1);
    }
  });

  it('brisanje nacrta vraća fajlove fotografija za čišćenje poslije commita', async () => {
    const id = await mk();
    await addOk(id);
    const r = await deleteDraft(db, ACTOR, id);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.files).toHaveLength(4);
    expect(await rows(id)).toHaveLength(0); // ON DELETE CASCADE
    await removeFiles(db, ACTOR, id, r.files!);
    expect(await filesOn(id)).toEqual([]);
  });

  it('deleteVariants i parsiranje ostaju unutar UPLOADS_DIR (ključ izvan oblika se odbija)', async () => {
    await expect(deleteVariants('properties/../../x/00000000-0000-4000-8000-000000000000', [480])).rejects.toThrow();
    expect(() => newStorageKeyFromUpload('p1', '../../etc/passwd')).toThrow();
    expect(existsSync(root)).toBe(true);
  });
});
