// Poredi fajlove u UPLOADS_DIR sa tabelom property_image. Podrazumijevano samo IZVJEŠTAJ (dry-run); brisanje samo uz --delete.
//   node scripts/orphans.mjs [--delete] [--min-age-minutes=60]   (najmanje 5)
// Koristi DATABASE_URL (ac_app, samo čitanje) i UPLOADS_DIR iz okruženja / .env. Ne ispisuje URL baze.
import { existsSync } from 'node:fs';
import postgres from 'postgres';
import { DEFAULT_MIN_AGE_MS, deleteOrphans, findOrphans, resolveStorage } from './lib/orphans.mjs';

if (existsSync('.env') && (!process.env.DATABASE_URL || !process.env.UPLOADS_DIR)) process.loadEnvFile('.env');
const args = process.argv.slice(2);
const doDelete = args.includes('--delete');
const ageArg = args.find((a) => a.startsWith('--min-age-minutes='));
const minAgeMs = ageArg ? Number(ageArg.split('=')[1]) * 60_000 : DEFAULT_MIN_AGE_MS;
const unknown = args.filter((a) => a !== '--delete' && !a.startsWith('--min-age-minutes='));
if (unknown.length || !Number.isFinite(minAgeMs)) {
  console.error('Upotreba: node scripts/orphans.mjs [--delete] [--min-age-minutes=N]');
  process.exit(2);
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL nije postavljen (vidi .env.example)');
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL, { max: 1 });
try {
  const { props } = await resolveStorage(process.env.UPLOADS_DIR);
  const rows = await sql`SELECT storage_key FROM property_image`;
  const result = await findOrphans({ props, dbKeys: new Set(rows.map((r) => r.storage_key)), minAgeMs });
  console.log(`Pregledano fajlova: ${result.scanned}. Orphan (starije od ${Math.round(minAgeMs / 60000)} min): ${result.orphans.length}. Premlado za brisanje: ${result.tooYoung.length}. Redovi u bazi bez fajlova: ${result.missing.length}.`);
  for (const f of result.orphans) console.log(`  orphan  ${f.file}  (${f.size} B)`);
  for (const k of result.missing) console.log(`  nedostaje u storage-u  ${k}`);
  if (!doDelete) console.log(result.orphans.length ? 'Dry-run: ništa nije obrisano. Za brisanje dodajte --delete.' : 'Dry-run: nema šta brisati.');
  else {
    const r = await deleteOrphans({
      props,
      orphans: result.orphans,
      stillOrphan: async (key) => (await sql`SELECT 1 FROM property_image WHERE storage_key = ${key} LIMIT 1`).length === 0,
    });
    console.log(`Obrisano: ${r.deleted}. Preskočeno: ${r.skipped.length}.`);
    for (const s of r.skipped) console.log(`  preskočeno ${s.file}: ${s.reason}`);
  }
  process.exitCode = result.missing.length ? 3 : 0;
} catch (e) {
  console.error('Greška:', e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
} finally {
  await sql.end();
}
