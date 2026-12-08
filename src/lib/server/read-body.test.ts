import { describe, expect, it } from 'vitest';
import { readLimitedBody } from './read-body';

/** Tok koji NE nosi Content-Length i broji koliko je bajtova stvarno povučeno. */
function stream(chunkBytes: number, chunks: number, stallAfter?: number) {
  let pulled = 0;
  let i = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (stallAfter !== undefined && i >= stallAfter) return new Promise(() => {}); // pošiljalac staje
      if (i++ >= chunks) return c.close();
      pulled += chunkBytes;
      c.enqueue(new Uint8Array(chunkBytes));
    },
  }, { highWaterMark: 0 });
  return { req: { body } as Pick<Request, 'body'>, pulled: () => pulled };
}

describe('readLimitedBody (limit stvarno primljenih bajtova, bez Content-Length)', () => {
  it('tačno na limitu prolazi, jedan bajt preko limita je too_large', async () => {
    expect((await readLimitedBody(stream(1000, 10).req, 10_000, 1000) as Buffer).length).toBe(10_000);
    expect(await readLimitedBody(stream(1001, 10).req, 10_000, 1000)).toBe('too_large');
  });
  it('beskonačan/ogroman tok se prekida odmah poslije prekoračenja (ne čita se višak)', async () => {
    const s = stream(64 * 1024, 100_000); // 6.5 GB ako bi se čitalo do kraja
    expect(await readLimitedBody(s.req, 1024 * 1024, 1000)).toBe('too_large');
    expect(s.pulled()).toBeLessThanOrEqual(1024 * 1024 + 64 * 1024);
  });
  it('pošiljalac koji stane (slowloris) se prekida timeoutom', async () => {
    expect(await readLimitedBody(stream(10, 5, 2).req, 1_000_000, 150)).toBe('timeout');
  });
  it('bez tijela: prazan buffer', async () => {
    expect((await readLimitedBody({ body: null }, 10, 100) as Buffer).length).toBe(0);
  });
});
