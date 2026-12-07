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

export default function setup() {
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
