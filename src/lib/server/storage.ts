import 'server-only';
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ImageVariant } from './images';

// Disk u UPLOADS_DIR; u bazi su samo ključ, dimenzije i redosljed. Ključ: properties/<propertyId>/<uuid>, varijanta: <key>-<w>.webp.
const ID = '[A-Za-z0-9_-]{1,64}';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const KEY_RE = new RegExp(`^properties/${ID}/${UUID}$`);
const VARIANT_RE = new RegExp(`^(properties/${ID}/${UUID})-(\\d{2,4})\\.webp$`);

export function uploadsRoot(): string {
  const dir = process.env.UPLOADS_DIR;
  if (!dir) throw new Error('UPLOADS_DIR nije postavljen (vidi .env.example)');
  return path.resolve(dir);
}

export function newStorageKey(propertyId: string): string {
  const key = `properties/${propertyId}/${randomUUID()}`;
  assertKey(key);
  return key;
}

/** Ključ izveden iz UUID-a koji generiše klijent (idempotentan upload); drugi oblik se odbija. */
export function newStorageKeyFromUpload(propertyId: string, uploadId: string): string {
  if (!new RegExp(`^${UUID}$`).test(uploadId)) throw new Error('Neispravan uploadId');
  const key = `properties/${propertyId}/${uploadId.toLowerCase()}`;
  assertKey(key);
  return key;
}

export function assertKey(key: string): void {
  if (!KEY_RE.test(key)) throw new Error('Neispravan ključ fotografije');
}

/** Parsira "<key>-<w>.webp"; null ako ne odgovara obliku (npr. ../, apsolutna putanja, druga ekstenzija). */
export function parseVariantPath(rel: string): { key: string; width: number } | null {
  const m = VARIANT_RE.exec(rel);
  return m?.[1] && m[2] ? { key: m[1], width: Number(m[2]) } : null;
}

function variantFile(root: string, key: string, width: number): string {
  assertKey(key);
  const file = path.resolve(root, `${key}-${width}.webp`);
  if (!file.startsWith(root + path.sep)) throw new Error('Putanja izvan UPLOADS_DIR');
  return file;
}

/**
 * Upisuje sve varijante ili nijednu: svaki fajl ide u privremeni pa rename; pri grešci se sve obriše.
 * Vraća širine upisanih varijanti.
 */
export async function saveVariants(key: string, variants: ImageVariant[]): Promise<number[]> {
  const root = uploadsRoot();
  const written: string[] = [];
  try {
    for (const v of variants) {
      const file = variantFile(root, key, v.width);
      await mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.${randomUUID()}.tmp`;
      written.push(tmp);
      await writeFile(tmp, v.data, { flag: 'wx' });
      await rename(tmp, file);
      written.push(file);
    }
  } catch (e) {
    await Promise.all(written.map((f) => rm(f, { force: true })));
    throw e;
  }
  return variants.map((v) => v.width);
}

/** Poziva se tek poslije uspješnog commita u bazi (ili pri rollback-u uploada). */
export async function deleteVariants(key: string, widths: readonly number[]): Promise<void> {
  const root = uploadsRoot();
  await Promise.all(widths.map((w) => rm(variantFile(root, key, w), { force: true })));
}

/**
 * Čita varijantu samo ako je OBIČAN fajl unutar UPLOADS_DIR: simlink (na fajl ili direktorijum) i putanja koja se
 * realpath-om razriješi van korijena daju null (nalaz 9). Korijen se također razrješava (UPLOADS_DIR smije biti simlink).
 */
export async function readVariant(key: string, width: number): Promise<Buffer | null> {
  try {
    const root = await realpath(uploadsRoot());
    const file = variantFile(uploadsRoot(), key, width);
    if (!(await lstat(file)).isFile()) return null; // simlink ili direktorijum
    const real = await realpath(file);
    if (!real.startsWith(root + path.sep)) return null; // simlinkovan direktorijum na putu
    return await readFile(real);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return null;
    throw e;
  }
}
