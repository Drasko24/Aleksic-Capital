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

export function parseMode(argv: string[]): { apply: boolean } {
  const apply = argv.includes('--apply');
  if (apply && argv.includes('--dry-run')) throw new Error('--apply i --dry-run se isključuju.');
  const unknown = argv.filter((a) => a !== '--apply' && a !== '--dry-run');
  if (unknown.length) throw new Error(`Nepoznat argument: ${unknown.join(' ')}`);
  return { apply };
}
