// Uvoz stvarnih stanova iz docs/assets/raw/STANOVI u ciljnu bazu (DATABASE_URL).
//   npm run import:stanovi              → dry-run (podrazumijevano), ništa se ne upisuje
//   npm run import:stanovi -- --apply   → upis u bazu
// Idempotentno (ključ = naziv foldera). Detalji: src/data/import-stanovi.ts, docs/plans/stanovi-inventar.md.
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { importStanovi, replacePhotos, slugFor, type ImportItem, type ImportReport } from '../src/data/import-stanovi';
import { closeDb, getDb } from '../src/lib/server/db';
import { FEATURED, PHOTO_ORDER } from './data/stanovi-photos';
import { STAN_CITY, STANOVI } from './data/stanovi';
import { parseMode, resolveTarget } from './lib/target-db';

const ROOT = process.env.STANOVI_DIR ?? 'docs/assets/raw/STANOVI';

function buildItems(): ImportItem[] {
  return STANOVI.map((spec) => {
    const dir = path.join(ROOT, spec.folder);
    const preReasons: string[] = [];
    let files: string[] = [];
    try {
      files = readdirSync(dir)
        .filter((f) => !f.startsWith('.') && !f.toLowerCase().endsWith('.txt') && statSync(path.join(dir, f)).isFile())
        .sort();
    } catch {
      preReasons.push(`Folder ${spec.folder} nije pronađen.`);
    }
    const order = PHOTO_ORDER[spec.folder];
    let photoFiles: string[] = [];
    if (files.length > 0) {
      const valid = order !== undefined && order.length === files.length && new Set(order).size === files.length && order.every((i) => Number.isInteger(i) && i >= 0 && i < files.length);
      if (valid) photoFiles = order.map((i) => path.join(dir, files[i]!));
      else preReasons.push('Redoslijed fotografija ne odgovara sadržaju foldera.');
    }
    return { spec, city: STAN_CITY, photoFiles, featured: FEATURED.includes(spec.folder), preReasons };
  });
}

function print(report: ImportReport) {
  for (const i of report.items) {
    const extra = [i.featured ? 'istaknut' : '', i.existed ? 'već postoji' : '', `foto +${i.photosAdded}/${i.photosExisting} postojeće`].filter(Boolean).join(', ');
    console.log(`${i.folder.padEnd(8)} ${i.status.padEnd(9)} ${i.slug}  (${extra})`);
    for (const r of i.reasons) console.log(`           razlog: ${r}`);
    for (const p of i.photoIssues) console.log(`           foto ${p.file}: ${p.code}: ${p.message}`);
  }
  const n = (s: string) => report.items.filter((i) => i.status === s).length;
  console.log(`\nUkupno ${report.items.length}: objavljeno ${n('published')}, nacrt ${n('draft')}, odbijeno ${n('rejected')}, arhivirano ${n('archived')}; istaknuto ${report.items.filter((i) => i.featured).length}.`);
  if (report.apply) console.log(report.cacheInvalidated ? 'Keš istaknut.' : `Keš NIJE istaknut: ${report.cacheWarning ?? 'nije pokušano'}`);
}

async function main() {
  const { apply, replacePhotos: target } = parseMode(process.argv.slice(2));
  const t = resolveTarget();
  console.log(`${apply ? 'APPLY' : 'DRY-RUN'} na bazi ${t.database} (${t.host}:${t.port})`);
  try {
    if (target !== undefined) {
      const item = buildItems().find((i) => i.spec.folder === target || slugFor(i.spec) === target);
      if (!item) throw new Error(`Nepoznat stan: ${target} (očekuje se naziv foldera ili slug).`);
      const r = await replacePhotos(getDb(), item, { apply });
      console.log(`${r.folder} ${r.slug}: ${r.ok ? (apply ? 'zamijenjeno' : 'bilo bi zamijenjeno') : 'NIJE zamijenjeno'}; staro ${r.removed}, novo ${r.added}`);
      for (const x of r.reasons) console.log(`  razlog: ${x}`);
      for (const p of r.photoIssues) console.log(`  foto ${p.file}: ${p.code}: ${p.message}`);
      if (apply && r.cacheInvalidated === false) console.log(`Keš NIJE istaknut: ${r.cacheWarning ?? ''}`);
      console.log('Lokalno: npm run cache:clear + restart. Produkcija: restart app kontejnera.');
      if (!r.ok) process.exitCode = 1;
      return;
    }
    const report = await importStanovi(getDb(), buildItems(), { apply });
    print(report);
    console.log('Lokalno: npm run cache:clear + restart. Produkcija: restart app kontejnera.');
    // Izvještaj je dodatak: u kontejneru je korijenski FS read-only, pa neuspjeh upisa ne smije oboriti uvoz koji je već u bazi.
    try {
      mkdirSync('.artifacts/stanovi', { recursive: true });
      writeFileSync(`.artifacts/stanovi/import-${apply ? 'apply' : 'dry-run'}.json`, JSON.stringify(report, null, 1));
    } catch {
      console.log('JSON izvještaj nije upisan (folder nije upisiv).');
    }
  } catch (e) {
    console.error('Uvoz nije uspio:', e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

void main();
