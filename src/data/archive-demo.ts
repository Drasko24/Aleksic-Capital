import 'server-only';
import { eq } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { setPublication, type Db } from '@/lib/server/admin-properties';
import { audit } from '@/lib/server/audit';
import { invalidateProperties } from '@/lib/server/cache-tags';

export interface ArchiveOptions {
  apply: boolean;
  /** Default: `invalidateProperties` (isti keš tagovi kao admin mutacije). */
  invalidate?: (slugs: string[]) => void;
}

export interface ArchiveReport {
  apply: boolean;
  archived: { id: string; slug: string }[];
  skipped: { id: string; slug: string; reason: string }[];
  cacheInvalidated: boolean | null;
  cacheWarning?: string;
}

/** Arhivira sve oglase sa is_demo = true. Nacrt se ne može arhivirati (dozvoljeni prelazi), pa se prijavljuje. */
export async function archiveDemo(db: Db, options: ArchiveOptions): Promise<ArchiveReport> {
  const rows = await db.select({ id: schema.property.id, slug: schema.property.slug, publication: schema.property.publication }).from(schema.property).where(eq(schema.property.isDemo, true));
  const report: ArchiveReport = { apply: options.apply, archived: [], skipped: [], cacheInvalidated: null };
  for (const row of rows) {
    if (row.publication === 'archived') continue;
    if (row.publication === 'draft') {
      report.skipped.push({ id: row.id, slug: row.slug, reason: 'Nacrt se ne može arhivirati (dozvoljeni prelazi statusa).' });
      continue;
    }
    if (options.apply) {
      const done = await setPublication(db, null, row.id, 'archived'); // skida i istaknuto, upisuje audit
      if (!done.ok) {
        report.skipped.push({ id: row.id, slug: row.slug, reason: done.message });
        continue;
      }
    }
    report.archived.push({ id: row.id, slug: row.slug });
  }
  if (options.apply && report.archived.length > 0) {
    try {
      (options.invalidate ?? invalidateProperties)(report.archived.map((a) => a.slug));
      report.cacheInvalidated = true;
    } catch (e) {
      report.cacheInvalidated = false;
      report.cacheWarning = e instanceof Error ? e.message : String(e);
      console.error('Invalidacija keša nije uspjela:', report.cacheWarning);
      await audit(db, { action: 'property.cache_invalidation_failed', actorId: null, entity: 'property', details: { slugs: report.archived.length } }).catch(() => {});
    }
  }
  return report;
}
