/**
 * Čita tijelo zahtjeva najviše do `limit` STVARNO primljenih bajtova, nezavisno od Content-Length zaglavlja
 * (zaglavlje je samo rana provjera). Veće tijelo se prekida bez buffer-ovanja viška; spor pošiljalac se prekida poslije `timeoutMs`.
 */
export async function readLimitedBody(req: Pick<Request, 'body'>, limit: number, timeoutMs: number): Promise<Buffer | 'too_large' | 'timeout'> {
  if (!req.body) return Buffer.alloc(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    void reader.cancel('timeout').catch(() => {});
  }, timeoutMs);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        if (timedOut) return 'timeout'; // cancel() završava tok kao „done“: ne smije se vratiti okrnjeno tijelo
        break;
      }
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
    clearTimeout(timer);
  }
  return Buffer.concat(chunks, total);
}
