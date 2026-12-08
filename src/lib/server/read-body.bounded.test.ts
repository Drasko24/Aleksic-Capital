import { describe, expect, it } from 'vitest';
import { boundedRequest, readLimitedBody } from './read-body';

function slowBody(chunkBytes: number, chunks: number, delayMs: number) {
  let i = 0;
  return new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(c) {
      if (i++ >= chunks) return c.close();
      await new Promise((r) => setTimeout(r, delayMs));
      c.enqueue(new Uint8Array(chunkBytes));
    },
  });
}

describe('readLimitedBody: idle i ukupni timeout', () => {
  it('kapanje bajt po bajt (svaki dio unutar idle roka) prekida ukupni rok', async () => {
    expect(await readLimitedBody({ body: slowBody(1, 100, 20) }, 1000, { idleMs: 100, totalMs: 300 })).toBe('timeout');
  });
  it('razmak veći od idle roka prekida i prije ukupnog roka', async () => {
    const t0 = Date.now();
    expect(await readLimitedBody({ body: slowBody(1, 2, 400) }, 1000, { idleMs: 100, totalMs: 5000 })).toBe('timeout');
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});

describe('boundedRequest', () => {
  const post = (body: BodyInit | null, headers: Record<string, string> = {}) => new Request('http://x.test/api', { method: 'POST', headers, body, ...(body instanceof ReadableStream ? { duplex: 'half' } : {}) } as RequestInit);
  it('GET prolazi netaknut', async () => {
    const req = new Request('http://x.test/api');
    expect(await boundedRequest(req)).toBe(req);
  });
  it('tijelo do limita se prosljeđuje cijelo, preko limita 413', async () => {
    const ok = await boundedRequest(post('{"a":1}'), 100);
    expect(ok).toBeInstanceOf(Request);
    expect(await (ok as Request).text()).toBe('{"a":1}');
    const big = await boundedRequest(post(slowBody(50, 5, 0)), 100);
    expect(big).toBeInstanceOf(Response);
    expect((big as Response).status).toBe(413);
  });
});
