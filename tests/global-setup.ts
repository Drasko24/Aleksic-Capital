// Gradi produkcijski build za HTTP testove u .next-test (nikad .next dev servera), bez baze (DATABASE_URL prazan),
// i preskače gradnju ako je build svjež u odnosu na izvorni kod.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const DIST = '.next-test';

function newestMtime(dir: string): number {
  let newest = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.next')) continue;
    const full = path.join(dir, e.name);
    newest = Math.max(newest, e.isDirectory() ? newestMtime(full) : statSync(full).mtimeMs);
  }
  return newest;
}

/** Nalaz 12: zaostale tabele/šeme van migracija u _test bazi (npr. `phase0_denied` iz faze 0) se uklanjaju prije testova. Samo kroz guard (_test, lokalno). */
async function dropStrayTestObjects() {
  const { testUrls } = await import('./db/guard');
  const { default: postgres } = await import('postgres');
  let url: string;
  try {
    url = testUrls().owner;
  } catch {
    return; // bez TEST_* konfiguracije (npr. samo unit testovi) nema šta čistiti
  }
  const owner = postgres(url, { max: 1, connect_timeout: 5, onnotice: () => {} });
  try {
    await owner.unsafe('DROP TABLE IF EXISTS public.phase0_denied CASCADE');
  } catch {
    // baza nedostupna: DB testovi će sami pasti sa jasnom greškom
  } finally {
    await owner.end({ timeout: 2 });
  }
}

const CONTAINER = 'aleksic-capital-dev-db-1';
// Baze koje testovi i Playwright očekuju (isto kao scripts/db/init-roles.sh). Migrira se samo _test; _b_test i _e2e
// dobijaju šemu od vlastitih testova (admin-http, e2e-prepare).
const APP_DATABASES = ['aleksic_capital_test', 'aleksic_capital_b_test', 'aleksic_capital_e2e'];

function adminPsql(db: string, input: string, env: string[] = []) {
  const args = ['exec', '-i', ...env.flatMap((e) => ['-e', e]), CONTAINER, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'ac_admin', '-d', db, '-At'];
  return execFileSync('docker', args, { input, stdio: ['pipe', 'pipe', 'pipe'] }).toString();
}

/**
 * Hermetičnost: na praznom serveru (svjež Postgres u CI-ju) pravi test baze, uloge i grantove istom skriptom kao deploy
 * (deploy/db-roles.sh, po bazi), pa primjenjuje migracije kao owner. Idempotentno; nikad ne dira dev bazu.
 * Kontejner ima ime iz docker-compose.yml (projekat aleksic-capital-dev), isto kao u tests/db/migration-chain.test.ts.
 */
async function ensureTestDatabases() {
  const { testUrls } = await import('./db/guard');
  let urls: ReturnType<typeof testUrls>;
  try {
    urls = testUrls();
  } catch {
    return; // bez TEST_* konfiguracije (npr. samo unit testovi) nema šta pripremati
  }
  const rolesScript = readFileSync('deploy/db-roles.sh', 'utf8');
  for (const db of APP_DATABASES) {
    if (!/^[a-z0-9_]+_(test|e2e)$/.test(db)) throw new Error(`ensureTestDatabases: neočekivano ime baze ${db}`);
    adminPsql('postgres', `SELECT 'CREATE DATABASE ${db}' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${db}') \\gexec\n`);
    execFileSync('docker', ['exec', '-i', '-e', `POSTGRES_DB=${db}`, CONTAINER, 'sh', '-s'], { input: rolesScript, stdio: ['pipe', 'pipe', 'pipe'] });
  }
  const r = spawnSync(process.execPath, ['scripts/migrate.mjs'], {
    env: { ...process.env, MIGRATE_DATABASE_URL: urls.owner },
    encoding: 'utf8',
  });
  if (r.status !== 0) throw new Error(`migracije _test baze nisu prošle: ${(r.stdout ?? '') + (r.stderr ?? '')}`.replace(/postgres:\/\/\S+/g, '[url]'));
}

export default async function setup() {
  await ensureTestDatabases();
  await dropStrayTestObjects();
  let builtAt = 0;
  try {
    builtAt = statSync(path.join(DIST, 'BUILD_ID')).mtimeMs;
  } catch {}
  const sources = Math.max(newestMtime('src'), newestMtime('public'), statSync('next.config.ts').mtimeMs, statSync('package.json').mtimeMs);
  if (builtAt > sources) return;
  execFileSync(process.execPath, ['node_modules/next/dist/bin/next', 'build'], {
    env: { ...process.env, NEXT_DIST_DIR: DIST, DATABASE_URL: '', NODE_ENV: 'production' },
    stdio: 'ignore',
  });
}
