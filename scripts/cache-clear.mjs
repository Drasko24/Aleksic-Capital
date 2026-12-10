// Briše keš direktorij ciljnog distDir-a (NEXT_DIST_DIR, podrazumijevano .next): <distDir>/cache (Data Cache, slike, build keš).
// Zaustavljen server ga ne koristi; pokrenut server drži i memorijski keš, pa ga treba restartovati.
//   npm run cache:clear
import { rmSync } from 'node:fs';
import path from 'node:path';

const dist = process.env.NEXT_DIST_DIR || '.next';
if (path.isAbsolute(dist) || dist.split(/[\\/]/).includes('..')) {
  console.error(`Odbijeno: NEXT_DIST_DIR mora biti relativan i unutar projekta (${dist}).`);
  process.exit(1);
}
// `next dev` drži Data Cache u <distDir>/dev/cache, a build/start u <distDir>/cache.
for (const target of [path.join(dist, 'cache'), path.join(dist, 'dev', 'cache')]) {
  rmSync(target, { recursive: true, force: true });
  console.log(`Obrisano: ${target}`);
}
console.log('Restartujte server da se isprazni i memorijski keš.');
