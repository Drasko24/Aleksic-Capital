// Arhivira sve demo oglase (is_demo = true) u ciljnoj bazi (DATABASE_URL).
//   npm run archive:demo              → dry-run (podrazumijevano)
//   npm run archive:demo -- --apply   → arhiviranje
// seed-demo i fixture-i ostaju netaknuti (koriste ih testovi i e2e baza).
import { mkdirSync, writeFileSync } from 'node:fs';
import { archiveDemo } from '../src/data/archive-demo';
import { closeDb, getDb } from '../src/lib/server/db';
import { parseMode, resolveTarget } from './lib/target-db';

async function main() {
  const { apply } = parseMode(process.argv.slice(2));
  const t = resolveTarget();
  console.log(`${apply ? 'APPLY' : 'DRY-RUN'} na bazi ${t.database} (${t.host}:${t.port})`);
  try {
    const report = await archiveDemo(getDb(), { apply });
    for (const a of report.archived) console.log(`${apply ? 'arhivirano' : 'bilo bi arhivirano'}: ${a.slug}`);
    for (const s of report.skipped) console.log(`preskočeno: ${s.slug}: ${s.reason}`);
    console.log(`\nDemo oglasa ${apply ? 'arhivirano' : 'za arhiviranje'}: ${report.archived.length}, preskočeno: ${report.skipped.length}.`);
    if (apply && report.archived.length) console.log(report.cacheInvalidated ? 'Keš istaknut.' : `Keš NIJE istaknut: ${report.cacheWarning ?? 'nije pokušano'}`);
    console.log('Lokalno: npm run cache:clear + restart. Produkcija: restart app kontejnera.');
    mkdirSync('.artifacts/stanovi', { recursive: true });
    writeFileSync(`.artifacts/stanovi/archive-${apply ? 'apply' : 'dry-run'}.json`, JSON.stringify(report, null, 1));
  } catch (e) {
    console.error('Arhiviranje nije uspjelo:', e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

void main();
