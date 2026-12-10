import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';

// drizzle-kit ne učitava .env sam. Migracije idu kao ac_owner (MIGRATE_DATABASE_URL), nikad kao runtime korisnik.
if (existsSync('.env')) process.loadEnvFile('.env');

const url = process.env.MIGRATE_DATABASE_URL;
if (!url) throw new Error('MIGRATE_DATABASE_URL nije postavljen (vidi .env.example)');

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url },
});
