// Build-faza image-a (Dockerfile): operativne skripte se kompajliraju u čist JS, pa u runtime image-u ne trebaju
// tsx, esbuild ni drizzle-kit. Svaka skripta je samostalna (zavisnosti ugrađene); izvan paketa ostaje samo `sharp`
// (nativni modul, dolazi iz node_modules koje prati Next standalone).
//   node scripts/bundle-ops.mjs [izlazni folder]   (podrazumijevano build-ops/)
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';

const out = path.resolve(process.argv[2] ?? 'build-ops');
await mkdir(out, { recursive: true });

// `server-only` baca izvan Next-a (react-server uslov); skripte rade van Next procesa, pa je prazan modul.
// `next/cache` izvan Next procesa ne radi (revalidateTag baca); uvoz to hvata i prijavljuje upozorenjem, a keš se
// poslije uvoza ističe restartom app kontejnera (docs/handoff.md). Zato je ovdje zamjena koja baca istu vrstu greške.
const stubs = path.join(out, '.stubs');
await mkdir(stubs, { recursive: true });
await writeFile(path.join(stubs, 'empty.mjs'), 'export {};\n');
await writeFile(
  path.join(stubs, 'next-cache.mjs'),
  "const unavailable = () => { throw new Error('next/cache nije dostupan izvan Next procesa'); };\n" +
    'export const revalidateTag = unavailable;\nexport const updateTag = unavailable;\nexport const revalidatePath = unavailable;\n',
);

const common = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  external: ['sharp'],
  alias: { 'server-only': path.join(stubs, 'empty.mjs'), 'next/cache': path.join(stubs, 'next-cache.mjs') },
  banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
  logLevel: 'warning',
};

for (const [entry, name] of [
  ['scripts/migrate.mjs', 'migrate.mjs'],
  ['scripts/create-owner.ts', 'create-owner.mjs'],
  ['scripts/import-stanovi.ts', 'import-stanovi.mjs'],
]) {
  await build({ ...common, entryPoints: [entry], outfile: path.join(out, name) });
  console.log(`bundle: ${entry} → ${path.relative(process.cwd(), path.join(out, name))}`);
}
