export interface BodyTiming {
  /** Najduži razmak između dva primljena dijela tijela (spor pošiljalac / slowloris). */
  idleMs: number;
  /** Ukupno vrijeme čitanja tijela, bez obzira na to koliko dijelova stiže. */
  totalMs: number;
}

/**
 * Čita tijelo zahtjeva najviše do `limit` STVARNO primljenih bajtova, nezavisno od Content-Length zaglavlja
 * (zaglavlje je samo rana provjera). Veće tijelo se prekida bez buffer-ovanja viška. Vrijeme je ograničeno dvaput:
 * `timing` kao broj je ukupno vrijeme; kao objekat je idle (između dijelova) + ukupno. Poslije svakog ishoda
 * (uspjeh, limit, timeout, greška veze) čitač je oslobođen i tajmeri ugašeni.
 */
export async function readLimitedBody(req: Pick<Request, 'body'>, limit: number, timing: number | BodyTiming): Promise<Buffer | 'too_large' | 'timeout'> {
  if (!req.body) return Buffer.alloc(0);
  const { idleMs, totalMs } = typeof timing === 'number' ? { idleMs: timing, totalMs: timing } : timing;
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let timedOut = false;
  const expire = () => {
    timedOut = true;
    void reader.cancel('timeout').catch(() => {});
  };
  const totalTimer = setTimeout(expire, totalMs);
  let idleTimer = setTimeout(expire, idleMs);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        if (timedOut) return 'timeout'; // cancel() završava tok kao „done“: ne smije se vratiti okrnjeno tijelo
        break;
      }
      clearTimeout(idleTimer);
      idleTimer = setTimeout(expire, idleMs);
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel('too_large').catch(() => {});
        return 'too_large';
      }
      chunks.push(value);
    }
  } catch {
    return 'timeout';
  } finally {
    clearTimeout(totalTimer);
    clearTimeout(idleTimer);
    try {
      reader.releaseLock();
    } catch {}
  }
  return Buffer.concat(chunks, total);
}

export const JSON_BODY_LIMIT = 32 * 1024;
export const JSON_BODY_TIMING: BodyTiming = { idleMs: 5_000, totalMs: 10_000 };

const refuse = (status: number, error: string, message: string) => Response.json({ error, message }, { status, headers: { 'Cache-Control': 'no-store' } });

/**
 * Zajednički omotač za neautentifikovane endpointe (javne Route Handlere i Better Auth): tijelo se PRIJE parsiranja
 * pročita uz tvrd limit stvarno primljenih bajtova (i za chunked bez Content-Length) i vremenski limit, pa se
 * handleru predaje novi Request sa već pročitanim tijelom. Preko limita 413, spor pošiljalac 408.
 */
export async function boundedRequest(req: Request, limit = JSON_BODY_LIMIT, timing: BodyTiming = JSON_BODY_TIMING): Promise<Request | Response> {
  if (req.method === 'GET' || req.method === 'HEAD' || !req.body) return req;
  const declared = req.headers.get('content-length');
  if (declared !== null && /^\d+$/.test(declared) && Number(declared) > limit) {
    void req.body.cancel().catch(() => {});
    return refuse(413, 'too_large', 'Zahtjev je prevelik.');
  }
  const body = await readLimitedBody(req, limit, timing);
  if (body === 'too_large') return refuse(413, 'too_large', 'Zahtjev je prevelik.');
  if (body === 'timeout') return refuse(408, 'timeout', 'Zahtjev je predugo trajao.');
  const headers = new Headers(req.headers);
  headers.delete('transfer-encoding');
  headers.set('content-length', String(body.length));
  return new Request(req.url, { method: req.method, headers, body: new Uint8Array(body) });
}
