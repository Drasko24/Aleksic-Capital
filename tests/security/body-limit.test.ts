// Regresija za nalaz 2: neautentifikovani endpointi broje STVARNO primljene bajtove (i chunked bez Content-Length),
// vraćaju 413 preko limita i 408 za spor/zaglavljen zahtjev; memorija procesa ne raste.
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, TEST_SECRET, type TestServer } from '../helpers/next-server';
import { testUrls } from '../db/guard';

process.env.DATABASE_URL = testUrls().app;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
const PORT = 3432;
const BASE = `http://127.0.0.1:${PORT}`;
let server: TestServer;
const ENDPOINTS = ['/api/password/request', '/api/password/reset', '/api/invitations/accept', '/api/auth/sign-in/email'];
const rssMb = () => Number(execFileSync('ps', ['-o', 'rss=', '-p', String(server.pid)]).toString().trim()) / 1024;

beforeAll(async () => {
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1' });
}, 120_000);
afterAll(async () => server?.stop());

/** Chunked POST bez Content-Length; šalje `chunks` × `chunkBytes`, opciono staje poslije `stallAfter` dijelova. */
function chunked(path: string, chunkBytes: number, chunks: number, stallAfter?: number): Promise<{ status: number; sent: number; ms: number }> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let sent = 0;
    let settled = false;
    const done = (status: number) => {
      if (settled) return;
      settled = true;
      req.destroy();
      resolve({ status, sent, ms: Date.now() - t0 });
    };
    const req = http.request({ host: '127.0.0.1', port: PORT, path, method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'transfer-encoding': 'chunked' } }, (res) => {
      res.resume();
      done(res.statusCode ?? 0);
    });
    req.on('error', () => done(-1));
    const buf = Buffer.alloc(chunkBytes, 0x61);
    let i = 0;
    const next = () => {
      if (settled || (stallAfter !== undefined && i >= stallAfter)) return;
      if (i++ >= chunks) return void req.end();
      sent += chunkBytes;
      if (req.write(buf)) setImmediate(next);
      else req.once('drain', next);
    };
    next();
  });
}

describe('tijelo zahtjeva bez Content-Length', () => {
  for (const p of ENDPOINTS) {
    it(`${p}: 64 KB chunked → 413`, async () => {
      expect((await chunked(p, 1024, 64)).status).toBe(413);
    });
    it(`${p}: Content-Length iznad limita → 413 bez čitanja`, async () => {
      const r = await fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: 'x'.repeat(40_000) });
      expect(r.status).toBe(413);
    });
    it(`${p}: zaglavljen pošiljalac → 408 u roku idle timeouta`, async () => {
      const r = await chunked(p, 10, 100, 2);
      expect(r.status).toBe(408);
      expect(r.ms).toBeLessThan(9_000);
    }, 20_000);
  }

  it('malo tijelo i dalje prolazi do handlera (400 za neispravan JSON, ne 413/408)', async () => {
    const r = await fetch(BASE + '/api/password/request', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: '{"email":"nije"}' });
    expect(r.status).toBe(400);
  });

  it('150 MB chunked: odbijeno, a RSS procesa ne raste za više od 60 MB', async () => {
    await chunked('/api/password/request', 1024, 10); // zagrijavanje
    const before = rssMb();
    const r = await chunked('/api/auth/sign-in/email', 64 * 1024, 2400);
    expect(r.status).toBe(413);
    expect(r.sent).toBeLessThan(10 * 1024 * 1024); // klijent je prekinut mnogo prije 150 MB
    expect(rssMb() - before).toBeLessThan(60);
  }, 60_000);
});
