import { type ChildProcess, spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { testUrls } from '../db/guard';

export const DIST = '.next-test';
// Guard se izvršava pri učitavanju modula, prije nego što test (po potrebi) postavi DATABASE_URL na test bazu.
const TEST_APP_URL = testUrls().app;
export const TEST_SECRET = 'test-secret-0123456789abcdef0123456789abcdef';

export interface TestServer {
  base: string;
  port: number;
  stop(): Promise<void>;
  log(): string;
  /** PID procesa `next start` (mjerenje memorije). */
  pid: number;
}

/**
 * `next start` iz .next-test nad *_test bazom. Keš (Data Cache) se briše pri pokretanju, osim uz `keepCache`
 * (test izolacije keša između dvije baze na istom buildu, bez brisanja).
 */
export async function startServer(port: number, env: Record<string, string | undefined> = {}, opts: { keepCache?: boolean } = {}): Promise<TestServer> {
  if (!opts.keepCache) rmSync(`${DIST}/cache`, { recursive: true, force: true });
  const base = `http://127.0.0.1:${port}`;
  const full: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: TEST_APP_URL,
    BETTER_AUTH_SECRET: TEST_SECRET,
    BETTER_AUTH_URL: base,
    HIBP_ENABLED: 'false',
    NEXT_DIST_DIR: DIST,
    NODE_ENV: 'production',
    AC_ALLOW_LOCAL_SMTP: '1', // lokalni test produkcijskog builda koristi Mailpit (start-guard, mail.ts)
    AC_ALLOW_NO_TRUSTED_PROXIES: '1', // lokalni test bez proxyja (start-guard.ts); testovi koji ga trebaju prosljeđuju TRUSTED_PROXIES
  };
  // Vitest postavlja TEST/VITEST*; Better Auth bi to uzeo kao test režim (npr. IP fallback 127.0.0.1). Server mora raditi kao produkcija.
  for (const k of Object.keys(full)) if (k === 'TEST' || k.startsWith('VITEST')) delete full[k];
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete full[k];
    else full[k] = v;
  }
  let log = '';
  const child: ChildProcess = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port), '-H', '127.0.0.1'], { env: full });
  child.stdout?.on('data', (d) => (log += d));
  child.stderr?.on('data', (d) => (log += d));
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(`${base}/robots.txt`)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
    if (i === 79) throw new Error('next start nije podignut:\n' + log);
  }
  return {
    base,
    port,
    pid: child.pid!,
    log: () => log,
    stop: () =>
      new Promise<void>((resolve) => {
        child.once('exit', () => resolve());
        child.kill('SIGTERM');
        setTimeout(() => child.kill('SIGKILL'), 3000).unref();
      }),
  };
}
