import 'server-only';
import { and, asc, eq, isNull } from 'drizzle-orm';
import sharp from 'sharp';
import * as schema from '@/db/schema';
import { variantWidths } from '@/lib/media';
import { makeBlurDataUrl, type ImageVariant } from '@/lib/server/images';
import { readVariant, saveVariants } from '@/lib/server/storage';
import type { Db } from '@/lib/server/admin-properties';

export interface BackfillReport {
  apply: boolean;
  scanned: number;
  /** Fotografije kojima je dopunjen (ili bi bio) blur placeholder. */
  blur: { id: string; key: string }[];
  /** Nove varijante (npr. 640 px) koje su napravljene (ili bi bile) iz postojećih. */
  variants: { key: string; width: number }[];
  /** Fotografije bez ijednog fajla na disku; ne diraju se. */
  missing: { id: string; key: string }[];
  /** Redovi sa blurom i svim varijantama: ništa za raditi. */
  untouched: number;
}

/**
 * Jedan prolaz kroz fotografije: (1) blur placeholder gdje ga nema, (2) varijante iz `variantWidths(width)` koje nedostaju
 * (npr. 640 px), napravljene iz najmanje postojeće varijante ≥ tražene širine. Idempotentno: drugi prolaz ne nalazi ništa.
 * Bez `apply` samo izvještava (ništa se ne piše ni u bazu ni na disk).
 */
export async function backfillPhotos(db: Db, options: { apply: boolean }): Promise<BackfillReport> {
  const rows = await db.select().from(schema.propertyImage).orderBy(asc(schema.propertyImage.propertyId), asc(schema.propertyImage.position));
  const report: BackfillReport = { apply: options.apply, scanned: rows.length, blur: [], variants: [], missing: [], untouched: 0 };
  for (const row of rows) {
    const wanted = variantWidths(row.width);
    const existing = new Map<number, Buffer>();
    // Samo postojanje i izvor za nove: čita se najmanja postojeća varijanta; ostale samo kad su potrebne.
    for (const w of wanted) {
      const buf = await readVariant(row.storageKey, w);
      if (buf) existing.set(w, buf);
    }
    if (existing.size === 0) {
      report.missing.push({ id: row.id, key: row.storageKey });
      continue;
    }
    const absent = wanted.filter((w) => !existing.has(w));
    const needBlur = row.blurDataUrl === null;
    if (absent.length === 0 && !needBlur) {
      report.untouched += 1;
      continue;
    }
    const created: ImageVariant[] = [];
    for (const w of absent) {
      // Izvor: najmanja postojeća varijanta ≥ w (bez upscale-a); ako je nema, varijanta se preskače.
      const sourceWidth = [...existing.keys()].filter((e) => e >= w).sort((a, b) => a - b)[0];
      if (sourceWidth === undefined) continue;
      const { data, info } = await sharp(existing.get(sourceWidth)!).resize({ width: w, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
      created.push({ width: info.width, height: info.height, data });
      report.variants.push({ key: row.storageKey, width: w });
    }
    let blur: string | null = null;
    if (needBlur) {
      const smallest = [...existing.keys()].sort((a, b) => a - b)[0]!;
      blur = await makeBlurDataUrl(existing.get(smallest)!);
      report.blur.push({ id: row.id, key: row.storageKey });
    }
    if (!options.apply) continue;
    if (created.length > 0) await saveVariants(row.storageKey, created);
    // `IS NULL` u uslovu: ako je upload u međuvremenu upisao blur, ne prepisuje se.
    if (blur !== null) await db.update(schema.propertyImage).set({ blurDataUrl: blur }).where(and(eq(schema.propertyImage.id, row.id), isNull(schema.propertyImage.blurDataUrl)));
  }
  return report;
}
