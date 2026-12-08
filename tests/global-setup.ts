// Gradi produkcijski build za HTTP testove u .next-test (nikad .next dev servera), bez baze (DATABASE_URL prazan),
// i preskače gradnju ako je build svjež u odnosu na izvorni kod.
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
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

export default async function setup() {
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
