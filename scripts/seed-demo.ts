// Seed demo oglasa u DATABASE_URL bazu (ac_app, samo DML). Pokretanje: npm run db:seed
// Idempotentno: postojeći oglasi se preskaču i ne mijenjaju. Fotografije idu u UPLOADS_DIR.
import { existsSync } from 'node:fs';
import { seedDemo } from '../src/data/seed-demo';
import { closeDb, getDb } from '../src/lib/server/db';

async function main() {
  if (existsSync('.env') && !process.env.DATABASE_URL) process.loadEnvFile('.env');
  try {
    const { inserted, skipped } = await seedDemo(getDb());
    console.log(`Seed demo: dodato ${inserted.length}, preskočeno ${skipped.length}`);
  } catch (e) {
    console.error('Seed nije uspio:', e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

void main();
