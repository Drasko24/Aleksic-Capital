// Klijentska logika uploada fotografija (bez React-a, pa je testabilna): validacija prije slanja, ID za idempotentno
// ponavljanje, slanje jednog fajla sa progresom i ograničeno automatsko ponavljanje.
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_PHOTOS = 40;
export const ACCEPT = 'image/jpeg,image/png,image/webp';
/**
 * Ponavljanje ide na vremenski budžet, ne na broj pokušaja: pun red obrade (503) ili prekid veze traju onoliko koliko traje
 * opterećenje, a fiksan broj pokušaja je tada lutrija (spor server → fajl odustane iako bi sljedeći pokušaj prošao).
 * Budžet je zbir svih čekanja između pokušaja; svi pokušaji nose ISTI uploadId, pa server ne pravi duplikat.
 */
export const RETRY_BUDGET_MS = 90_000;
const BACKOFF_BASE_MS = 1000;
const BACKOFF_CAP_MS = 10_000;
/**
 * Čekanje prije pokušaja `attempt` (1, 2, …): eksponencijalno 1, 2, 4, 8, 10 s…; Retry-After servera je donja granica;
 * jitter (do +50%) razvlači klijente koji se sudaraju na istom punom redu.
 */
export function retryDelayMs(attempt: number, retryAfterSec: number | null = null, rnd: () => number = Math.random): number {
  const expo = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** (attempt - 1));
  const floor = retryAfterSec ? Math.min(BACKOFF_CAP_MS, retryAfterSec * 1000) : 0;
  return Math.round(Math.max(expo, floor) * (1 + 0.5 * rnd()));
}

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** Poruka o grešci ili null. Server ponovo provjerava sve (stvarni format iz sadržaja). */
export function validateFile(file: { name: string; size: number; type: string }): string | null {
  if (/\.(heic|heif)$/i.test(file.name) || /^image\/(heic|heif)/i.test(file.type)) return 'HEIC format nije podržan. Pošaljite JPEG, PNG ili WebP.';
  if (file.size === 0) return 'Fajl je prazan.';
  if (file.size > MAX_FILE_BYTES) return 'Fotografija je veća od 15 MB.';
  if (file.type && !ALLOWED_TYPES.has(file.type)) return 'Dozvoljeni formati su JPEG, PNG i WebP.';
  return null;
}

/**
 * UUID v4 za `uploadId`. `crypto.randomUUID` postoji samo u sigurnom kontekstu (https/localhost), a test sa telefona
 * ide preko http://<LAN IP>, pa se koristi `getRandomValues` koji radi svuda.
 */
export function newUploadId(rnd: Pick<Crypto, 'getRandomValues'> = globalThis.crypto): string {
  const b = rnd.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export interface SendResult {
  status: number;
  body: { id?: string; message?: string; error?: string; duplicate?: boolean; warning?: string } | null;
  retryAfterSec: number | null;
}

/** Šalje sirove bajtove jednog fajla; XHR zbog upload progresa. Odbacuje se samo pri mrežnoj grešci/timeout-u. */
export function sendFile(propertyId: string, uploadId: string, file: Blob, onProgress: (loaded: number, total: number) => void): Promise<SendResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/admin/photos?propertyId=${encodeURIComponent(propertyId)}&uploadId=${encodeURIComponent(uploadId)}`);
    xhr.timeout = 180_000;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded, e.total);
    xhr.onerror = () => reject(new Error('network'));
    xhr.ontimeout = () => reject(new Error('timeout'));
    xhr.onload = () => {
      let body: SendResult['body'] = null;
      try {
        body = JSON.parse(xhr.responseText) as SendResult['body'];
      } catch {}
      const ra = Number(xhr.getResponseHeader('Retry-After'));
      resolve({ status: xhr.status, body, retryAfterSec: Number.isFinite(ra) && ra > 0 ? ra : null });
    };
    xhr.send(file);
  });
}

export type UploadOutcome = { ok: true; duplicate: boolean; warning?: string } | { ok: false; message: string; retryable: boolean };

const messageFor = (r: SendResult): string => {
  if (r.status === 401) return 'Sesija je istekla. Prijavite se ponovo.';
  if (r.status === 403) return 'Zahtjev je odbijen (provjerite da stranicu otvarate na ispravnoj adresi).';
  return r.body?.message ?? `Greška servera (${r.status}).`;
};

/**
 * Jedan fajl: 503 i mrežna greška se ponavljaju (backoff + jitter, poštuje Retry-After) dok zbir čekanja ne dosegne
 * RETRY_BUDGET_MS; tek tada konačna greška. Sve sa ISTIM uploadId. Ostalo je konačna greška; „Ponovi“ iz UI-ja je ručno i svjesno.
 */
export async function uploadWithRetry(
  send: () => Promise<SendResult>,
  opts: { sleep?: (ms: number) => Promise<void>; rnd?: () => number; budgetMs?: number; onRetry?: (reason: 'busy' | 'network', attempt: number) => void } = {},
): Promise<UploadOutcome> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const budget = opts.budgetMs ?? RETRY_BUDGET_MS;
  let waited = 0;
  let attempt = 0;
  /** Zakazuje ponavljanje; false kad bi čekanje probilo budžet. */
  const backoff = async (reason: 'busy' | 'network', retryAfterSec: number | null): Promise<boolean> => {
    attempt += 1;
    const delay = retryDelayMs(attempt, retryAfterSec, opts.rnd);
    if (waited + delay > budget) return false;
    waited += delay;
    opts.onRetry?.(reason, attempt);
    await sleep(delay);
    return true;
  };
  for (;;) {
    let r: SendResult;
    try {
      r = await send();
    } catch {
      if (await backoff('network', null)) continue;
      return { ok: false, message: 'Veza je prekinuta. Provjerite mrežu i pokušajte ponovo.', retryable: true };
    }
    if (r.status === 200 || r.status === 201) return { ok: true, duplicate: r.body?.duplicate === true, warning: r.body?.warning };
    if (r.status === 503) {
      if (await backoff('busy', r.retryAfterSec)) continue;
      return { ok: false, message: 'Server je trenutno zauzet obradom. Pokušajte ponovo za nekoliko trenutaka.', retryable: true };
    }
    return { ok: false, message: messageFor(r), retryable: r.status === 408 || r.status >= 500 };
  }
}
