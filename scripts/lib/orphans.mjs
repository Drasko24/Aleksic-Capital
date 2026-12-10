// Orphan fajlovi fotografija: fajlovi u UPLOADS_DIR/properties koji nemaju red u property_image (jezgro bez baze, testabilno).
// Sigurnosna pravila: samo <root>/properties/<id>/<uuid>-<w>.webp (i <...>.tmp privremeni upisi); simboličke veze i sve ostalo
// se preskaču; putanja se razrješava i mora ostati u <root>/properties; fajl mlađi od `minAgeMs` se ne dira (aktivni upload
// piše fajlove prije upisa u bazu); brisanje je tek uz eksplicitan zahtjev, a ključ se neposredno prije brisanja ponovo provjerava u bazi.
import { lstat, readdir, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const ID = '[A-Za-z0-9_-]{1,64}';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const VARIANT = new RegExp(`^(${UUID})-(\\d{2,4})\\.webp$`);
const TMP = new RegExp(`^${UUID}-\\d{2,4}\\.webp\\.${UUID}\\.tmp$`);
export const MIN_AGE_FLOOR_MS = 5 * 60 * 1000;
export const DEFAULT_MIN_AGE_MS = 60 * 60 * 1000;

/** Razrješava i provjerava storage korijen; baca grešku za opasne vrijednosti (/, home, bez `properties/`). */
export async function resolveStorage(uploadsDir) {
  if (!uploadsDir) throw new Error('UPLOADS_DIR nije postavljen');
  const root = await realpath(path.resolve(uploadsDir));
  if (root === path.parse(root).root || root === os.homedir() || root.split(path.sep).filter(Boolean).length < 2) {
    throw new Error(`UPLOADS_DIR (${root}) nije dozvoljen storage direktorijum`);
  }
  const props = path.join(root, 'properties');
  let st;
  try {
    st = await lstat(props);
  } catch {
    throw new Error(`${props} ne postoji; to nije storage direktorijum aplikacije`);
  }
  if (!st.isDirectory() || st.isSymbolicLink()) throw new Error(`${props} nije običan direktorijum`);
  return { root, props };
}

/** Svi fajlovi koji odgovaraju obliku; ostalo se ignoriše (ne prijavljuje i ne briše). */
export async function scanFiles(props) {
  const out = [];
  for (const dir of await readdir(props, { withFileTypes: true })) {
    if (!dir.isDirectory() || dir.isSymbolicLink() || !new RegExp(`^${ID}$`).test(dir.name)) continue;
    for (const f of await readdir(path.join(props, dir.name), { withFileTypes: true })) {
      if (!f.isFile()) continue;
      const m = VARIANT.exec(f.name);
      const tmp = TMP.test(f.name);
      if (!m && !tmp) continue;
      const file = path.join(props, dir.name, f.name);
      const st = await lstat(file);
      if (!st.isFile()) continue;
      const key = m ? `properties/${dir.name}/${m[1]}` : null;
      out.push({ file, key, tmp, mtimeMs: st.mtimeMs, size: st.size });
    }
  }
  return out;
}

/** @param {{ props: string, dbKeys: Set<string>, now?: number, minAgeMs?: number }} o */
export async function findOrphans({ props, dbKeys, now = Date.now(), minAgeMs = DEFAULT_MIN_AGE_MS }) {
  if (minAgeMs < MIN_AGE_FLOOR_MS) throw new Error(`Minimalna starost ne može biti manja od ${MIN_AGE_FLOOR_MS / 60000} min`);
  const files = await scanFiles(props);
  const orphans = [];
  const tooYoung = [];
  const present = new Set();
  for (const f of files) {
    if (f.key && dbKeys.has(f.key)) {
      present.add(f.key);
      continue;
    }
    (now - f.mtimeMs >= minAgeMs ? orphans : tooYoung).push(f);
  }
  const missing = [...dbKeys].filter((k) => !present.has(k));
  return { scanned: files.length, orphans, tooYoung, missing };
}

/** Briše samo fajlove iz `orphans`; `stillOrphan(key)` je svježa provjera u bazi neposredno prije brisanja. */
export async function deleteOrphans({ props, orphans, stillOrphan }) {
  let deleted = 0;
  const skipped = [];
  const propsReal = await realpath(props);
  for (const f of orphans) {
    const st = await lstat(f.file).catch(() => null);
    if (!st || !st.isFile()) continue; // nestao ili nije običan fajl (veze se ne brišu)
    const real = await realpath(f.file).catch(() => null);
    if (!real || !real.startsWith(propsReal + path.sep)) {
      skipped.push({ file: f.file, reason: 'izvan storage direktorijuma' });
      continue;
    }
    if (f.key && !(await stillOrphan(f.key))) {
      skipped.push({ file: f.file, reason: 'ključ je u međuvremenu upisan u bazu' });
      continue;
    }
    await rm(real, { force: true });
    deleted += 1;
  }
  return { deleted, skipped };
}
