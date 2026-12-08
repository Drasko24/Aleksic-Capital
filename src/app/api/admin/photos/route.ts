import { adminRoute } from '@/lib/server/authz';
import { addPhoto, precheckUpload } from '@/lib/server/admin-photos';
import { getDb } from '@/lib/server/db';
import { invalidateProperties } from '@/lib/server/cache-tags';
import { ImageError, imageLimiter, MAX_FILE_BYTES, processImage, QueueFullError } from '@/lib/server/images';

// POST /api/admin/photos?propertyId=<id>&uploadId=<uuid>, tijelo = sirovi bajtovi JEDNE fotografije (plan §7, §15.B).
// Ne smije biti u matcheru proxy.ts (proxy bi buffer-ovao tijelo). Redoslijed provjera (sve PRIJE čitanja tijela):
//   Origin + sesija (adminRoute) → parametri → Content-Length → postoji li oglas / ima li mjesta / je li uploadId već obrađen
//   → slot u redu obrade (jedna istovremena obrada, pun red = 503 + Retry-After) → TEK ONDA se čita tijelo (sa tvrdim limitom).
// `uploadId` (UUID koji generiše klijent) je ključ idempotentnosti: ponovljen zahtjev poslije izgubljenog odgovora ne pravi duplikat.
export const dynamic = 'force-dynamic';

const PROPERTY_ID = /^[A-Za-z0-9_-]{1,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BODY_TIMEOUT_MS = 120_000;
const RETRY_AFTER_SEC = 3;

const err = (status: number, error: string, message: string, headers?: Record<string, string>) => Response.json({ error, message }, { status, headers });

/** Čita tijelo najviše do MAX_FILE_BYTES; veće prekida bez buffer-ovanja viška. */
async function readBody(req: Request): Promise<Buffer | 'too_large' | 'timeout'> {
  if (!req.body) return Buffer.alloc(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const timer = setTimeout(() => void reader.cancel('timeout').catch(() => {}), BODY_TIMEOUT_MS);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_FILE_BYTES) {
        await reader.cancel('too_large').catch(() => {});
        return 'too_large';
      }
      chunks.push(value);
    }
  } catch {
    return 'timeout';
  } finally {
    clearTimeout(timer);
  }
  return Buffer.concat(chunks, total);
}

export const POST = adminRoute(async (req, staff) => {
  const url = new URL(req.url);
  const propertyId = url.searchParams.get('propertyId') ?? '';
  const uploadId = url.searchParams.get('uploadId') ?? '';
  if (!PROPERTY_ID.test(propertyId) || !UUID.test(uploadId)) return err(400, 'bad_request', 'Neispravni parametri zahtjeva.');

  const length = req.headers.get('content-length');
  if (length === null || !/^\d+$/.test(length)) return err(411, 'length_required', 'Zahtjev mora imati Content-Length.');
  if (Number(length) === 0) return err(400, 'empty', 'Fajl je prazan.');
  if (Number(length) > MAX_FILE_BYTES) return err(413, 'too_large', 'Fotografija je veća od 15 MB.');

  const db = getDb();
  const { status: pre, existing } = await precheckUpload(db, propertyId, uploadId);
  if (pre === 'not_found') return err(404, 'not_found', 'Oglas ne postoji.');
  if (pre === 'photo_limit') return err(409, 'photo_limit', 'Oglas može imati najviše 40 fotografija.');
  if (pre === 'duplicate') {
    void req.body?.cancel().catch(() => {});
    return Response.json({ id: existing?.id, position: existing?.position, duplicate: true }, { status: 200 });
  }

  let release: () => void;
  try {
    release = await imageLimiter.acquire();
  } catch (e) {
    if (e instanceof QueueFullError) {
      void req.body?.cancel().catch(() => {});
      return err(503, 'busy', e.message, { 'Retry-After': String(RETRY_AFTER_SEC) });
    }
    throw e;
  }
  try {
    const body = await readBody(req);
    if (body === 'too_large') return err(413, 'too_large', 'Fotografija je veća od 15 MB.');
    if (body === 'timeout') return err(408, 'timeout', 'Slanje fotografije je trajalo predugo.');
    let processed;
    try {
      processed = await processImage(body);
    } catch (e) {
      if (e instanceof ImageError) return err(e.code === 'too_large' ? 413 : 400, e.code, e.message);
      throw e;
    }
    const result = await addPhoto(db, staff.id, propertyId, uploadId, processed);
    if (!result.ok) {
      const status = result.code === 'not_found' ? 404 : result.code === 'photo_limit' ? 409 : 400;
      return err(status, result.code, result.message);
    }
    let warning: string | undefined;
    try {
      invalidateProperties(result.slugs);
    } catch (e) {
      console.error('Invalidacija keša nakon uploada nije uspjela:', e instanceof Error ? e.message : String(e));
      warning = 'Fotografija je sačuvana, ali javni prikaz još nije osvježen.';
    }
    return Response.json({ id: result.id, position: result.position, duplicate: result.duplicate, warning }, { status: result.duplicate ? 200 : 201 });
  } finally {
    release();
  }
});
