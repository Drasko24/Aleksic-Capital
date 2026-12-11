// Priprema zasebne e2e baze (aleksic_capital_e2e) prije Playwrighta: guard → migracije → čišćenje → seed → e2e nalozi.
// Dev baza se u e2e testovima NE dira. Pokreće se iz playwright.config.ts (webServer.command), a može i ručno:
//   node --conditions=react-server --import tsx scripts/e2e-prepare.ts
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../src/db/schema';
import { seedDemo } from '../src/data/seed-demo';
import { createAuth } from '../src/lib/server/auth';
import { createCredentialUser } from '../src/lib/server/auth-internal';
import { e2eUrls } from '../tests/db/guard';

if (existsSync('.env')) process.loadEnvFile('.env');

export const E2E_PASSWORD = 'Zlatna-Obala-7391-kvartal';
export const E2E_OWNER_EMAIL = 'e2e-owner@e2e.invalid';
export const E2E_ADMIN_EMAIL = 'e2e-admin@e2e.invalid';

async function main() {
  // 1) Guard prije svega: lokalni host, ime *_e2e, različita od dev/test baza.
  const urls = e2eUrls();

  const owner = postgres(urls.owner, { max: 1, connect_timeout: 5, onnotice: () => {} });
  const app = postgres(urls.app, { max: 2, connect_timeout: 5, onnotice: () => {} });
  try {
    // 2) Drugi sloj: stvarna veza mora završiti u *_e2e bazi (ne vjeruje se samo parsiranom URL-u).
    for (const [label, sql] of [['owner', owner], ['app', app]] as const) {
      const [row] = await sql`SELECT current_database() AS db`;
      if (!/_e2e$/.test(String(row?.db))) throw new Error(`${label}: stvarna baza "${row?.db}" ne završava na _e2e; prekid prije bilo kakve izmjene`);
    }

    const uploads = path.resolve(process.env.UPLOADS_DIR ?? '');
    if (!process.env.UPLOADS_DIR || path.basename(uploads) !== 'uploads-e2e') throw new Error('UPLOADS_DIR za e2e mora završavati na uploads-e2e');

    // 3) Migracije (isti skript kao u razvoju).
    const m = spawnSync(process.execPath, ['scripts/migrate.mjs'], { env: { ...process.env, MIGRATE_DATABASE_URL: urls.owner }, stdio: 'inherit' });
    if (m.status !== 0) throw new Error('Migracije e2e baze nisu uspjele');

    // 4) Čist početak: sve što testovi mijenjaju (oglasi, nalozi, sesije, audit, limiti).
    await owner`TRUNCATE property, property_image, admin_invitation, audit_log, rate_limit, session, account, verification, "user" RESTART IDENTITY CASCADE`;

    // 5) Fotografije idu u zaseban direktorij (provjereno u koraku 2), nikad u dev UPLOADS_DIR.
    rmSync(uploads, { recursive: true, force: true });
    mkdirSync(uploads, { recursive: true });
    // Data Cache e2e builda: oglasi dobijaju nove ključeve fotografija pri svakom seedu, pa keš iz prethodnog pokretanja
    // (kad se kod nije mijenjao, build ga ne poništava) pokazuje na fajlove kojih više nema.
    if (process.env.NEXT_DIST_DIR === '.next-e2e') rmSync(path.join('.next-e2e', 'cache'), { recursive: true, force: true });

    const db = drizzle(app, { schema });
    const seeded = await seedDemo(db);
    console.log(`e2e seed: ${seeded.inserted.length} oglasa`);

    const auth = createAuth({ db, baseURL: 'http://localhost:3100', secret: 'e2e-prepare-secret-0123456789abcdef0123', password: { hibpEnabled: false } });
    const ctx = await auth.$context;
    await createCredentialUser({ email: E2E_OWNER_EMAIL, name: 'E2E Owner', role: 'owner', password: E2E_PASSWORD }, { ctx, password: { hibpEnabled: false } });
    await createCredentialUser({ email: E2E_ADMIN_EMAIL, name: 'E2E Admin', role: 'admin', password: E2E_PASSWORD }, { ctx, password: { hibpEnabled: false } });
    console.log('e2e baza spremna (nalozi: owner i admin)');
  } finally {
    await owner.end({ timeout: 5 }).catch(() => {});
    await app.end({ timeout: 5 }).catch(() => {});
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error('e2e priprema nije uspjela:', e instanceof Error ? e.message : String(e));
    process.exit(1);
  },
);
