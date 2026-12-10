// Zajednički guard za skripte koje pišu u bazu iz env-a (import-stanovi, archive-demo).
// Ciljna baza je DATABASE_URL (ac_app, samo DML). Odbija _test i _e2e baze (one su samo za testove) i ne ispisuje kredencijale.
import { existsSync } from 'node:fs';

export interface Target {
  host: string;
  port: string;
  database: string;
}

export function resolveTarget(): Target {
  if (existsSync('.env') && !process.env.DATABASE_URL) process.loadEnvFile('.env');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL nije postavljen (vidi .env.example).');
  const u = new URL(url);
  const database = decodeURIComponent(u.pathname.replace(/^\//, ''));
  if (/_(test|e2e)$/.test(database)) throw new Error(`Skripta odbija bazu "${database}": _test i _e2e baze su samo za testove.`);
  if (!process.env.UPLOADS_DIR) throw new Error('UPLOADS_DIR nije postavljen (vidi .env.example).');
  return { host: u.hostname, port: u.port || '5432', database };
}

export function parseMode(argv: string[]): { apply: boolean; replacePhotos?: string } {
  let apply = false;
  let dry = false;
  let replacePhotos: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--apply') apply = true;
    else if (a === '--dry-run') dry = true;
    else if (a === '--replace-photos') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error('--replace-photos traži <slug|folder>.');
      replacePhotos = v;
    } else throw new Error(`Nepoznat argument: ${a}`);
  }
  if (apply && dry) throw new Error('--apply i --dry-run se isključuju.');
  return replacePhotos === undefined ? { apply } : { apply, replacePhotos };
}
