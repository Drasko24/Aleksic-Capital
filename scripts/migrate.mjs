// Primjena migracija preko drizzle-orm migratora (drizzle-kit ostaje samo za `generate`).
// URL: MIGRATE_DATABASE_URL (ac_owner). Opcionalni argument: folder migracija (default ./drizzle).
// Izlaz 1 na svaku grešku; migratora izvršava sve u jednoj transakciji, pa neuspjeh ne ostavlja djelimičnu promjenu.
import { existsSync } from 'node:fs';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

if (existsSync('.env') && !process.env.MIGRATE_DATABASE_URL) process.loadEnvFile('.env');

const url = process.env.MIGRATE_DATABASE_URL;
if (!url) {
  console.error('MIGRATE_DATABASE_URL nije postavljen (vidi .env.example)');
  process.exit(1);
}
const folder = process.argv[2] ?? './drizzle';

const sql = postgres(url, { max: 1, onnotice: () => {} });
let code = 0;
try {
  const count = async () => {
    const [t] = await sql`SELECT to_regclass('drizzle.__drizzle_migrations') AS t`;
    if (!t?.t) return 0;
    const [r] = await sql`SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`;
    return r?.n ?? 0;
  };
  const before = await count();
  await migrate(drizzle(sql), { migrationsFolder: folder });
  const after = await count();
  console.log(`Primijenjeno migracija: ${after - before} (ukupno u journalu: ${after})`);
} catch (e) {
  console.error('Migracija nije uspjela:', e instanceof Error ? e.message : String(e));
  code = 1;
} finally {
  await sql.end({ timeout: 5 }).catch(() => {});
}
process.exit(code);
