// /health po ugovoru (infra: docs/site-contract.md): tačno 200 kad baza odgovara; 503 za ≤ 2 s kad baza ne odgovara;
// bez redirecta i bez detalja u tijelu. Stvaran `next start` nad produkcijskim buildom.
import net from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type TestServer } from '../helpers/next-server';

const OK_PORT = 3395;
const HANG_PORT = 3396;
const DOWN_PORT = 3397;
let ok: TestServer;
let hang: TestServer;
let down: TestServer;
let blackhole: net.Server;
let blackholePort = 0;
const sockets = new Set<net.Socket>();

const probe = async (port: number) => {
  const started = Date.now();
  const res = await fetch(`http://127.0.0.1:${port}/health`, { redirect: 'manual' });
  return { res, body: await res.text(), ms: Date.now() - started };
};

beforeAll(async () => {
  // Poslužitelj koji prihvata TCP vezu i ne odgovara nikad (pauzirana baza).
  blackhole = net.createServer((s) => {
    sockets.add(s);
    s.on('error', () => {});
    s.on('close', () => sockets.delete(s));
  });
  await new Promise<void>((r) => blackhole.listen(0, '127.0.0.1', r));
  blackholePort = (blackhole.address() as net.AddressInfo).port;
  ok = await startServer(OK_PORT);
  hang = await startServer(HANG_PORT, { DATABASE_URL: `postgres://ac_app:x@127.0.0.1:${blackholePort}/aleksic_capital_test` });
  down = await startServer(DOWN_PORT, { DATABASE_URL: 'postgres://ac_app:x@127.0.0.1:1/aleksic_capital_test' });
}, 300_000);

afterAll(async () => {
  await Promise.all([ok?.stop(), hang?.stop(), down?.stop()]);
  for (const s of sockets) s.destroy();
  blackhole?.close();
});

describe('/health', () => {
  it('baza odgovara: tačno 200, tijelo "ok", bez redirecta i keša', async () => {
    const { res, body } = await probe(OK_PORT);
    expect(res.status).toBe(200);
    expect(res.redirected).toBe(false);
    expect(body).toBe('ok');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('location')).toBeNull();
  });

  it('baza prihvata vezu i ne odgovara (pauzirana): 503 za najviše 2 s, bez detalja', async () => {
    const { res, body, ms } = await probe(HANG_PORT);
    expect(res.status).toBe(503);
    expect(body).toBe('unavailable');
    expect(ms).toBeLessThan(2000);
  });

  it('baza nedostupna (veza odbijena): 503, bez detalja i bez stack trace-a', async () => {
    const { res, body } = await probe(DOWN_PORT);
    expect(res.status).toBe(503);
    expect(body).toBe('unavailable');
    expect(body).not.toMatch(/ECONNREFUSED|postgres|at /);
  });
});
