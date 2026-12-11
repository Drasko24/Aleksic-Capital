// Dopuna postojećih fotografija: blur placeholder (16 px WebP) i varijanta 640 px, iz postojećih varijanti.
// npm run photos:backfill            → dry-run (podrazumijevano), samo izvještaj
// npm run photos:backfill -- --apply → upis (baza + novi fajlovi u UPLOADS_DIR)
// Idempotentno. Ne dira originale ni postojeće varijante. Poslije --apply: npm run cache:clear + restart (produkcija: restart app kontejnera).
import { mkdirSync, writeFileSync } from 'node:fs';
import { backfillPhotos } from '../src/data/backfill-photos';
import { closeDb, getDb } from '../src/lib/server/db';
import { parseMode, resolveTarget } from './lib/target-db';

async function main() {
  const { apply } = parseMode(process.argv.slice(2));
  const t = resolveTarget();
  console.log(`${apply ? 'APPLY' : 'DRY-RUN'} na bazi ${t.database} (${t.host}:${t.port})`);
  try {
    const r = await backfillPhotos(getDb(), { apply });
    console.log(`Pregledano: ${r.scanned}. Blur ${apply ? 'dopunjen' : 'za dopunu'}: ${r.blur.length}. Varijante ${apply ? 'napravljene' : 'za pravljenje'}: ${r.variants.length}. Bez promjene: ${r.untouched}. Bez fajlova: ${r.missing.length}.`);
    for (const m of r.missing) console.log(`  bez fajlova: ${m.key}`);
    mkdirSync('.artifacts/photos', { recursive: true });
    writeFileSync(`.artifacts/photos/backfill-${apply ? 'apply' : 'dry-run'}.json`, JSON.stringify(r, null, 1));
    if (apply && (r.blur.length || r.variants.length)) console.log('Lokalno: npm run cache:clear + restart. Produkcija: restart app kontejnera.');
    if (!apply) console.log('Dry-run: ništa nije upisano. Dodaj --apply za upis.');
  } finally {
    await closeDb();
  }
}

main().catch((e: Error) => {
  console.error(`Dopuna nije uspjela: ${e.message}`);
  process.exitCode = 1;
});
