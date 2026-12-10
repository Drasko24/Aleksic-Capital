import 'server-only';
import type { Sql } from 'postgres';
import { MAX_WINDOW_SEC } from './rate-limit';

// Periodično čišćenje (plan §9, §15.D). Radi sa pravima `ac_app` (DELETE nad ovim tabelama; audit_log samo kroz
// SECURITY DEFINER `purge_audit_log`). Jedna instanca u datom trenutku: session-level pg advisory lock na JEDNOJ
// rezervisanoj konekciji, koja drži lock tokom svih koraka i oslobađa ga u `finally` (i poslije greške); ako konekcija
// pukne, Postgres sam oslobađa lock. Bezbjedno za više instanci aplikacije.
export const CLEANUP_LOCK_KEY = 7_460_221_903; // proizvoljna konstanta aplikacije (pg advisory lock, bigint)
export const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
export const AUDIT_RETENTION = '365 days';
/** Pozivnice se čuvaju još toliko poslije isteka/prihvatanja/povlačenja (da ih vlasnik vidi u pregledu). */
export const INVITATION_GRACE = '7 days';

export interface CleanupResult {
  skipped: boolean;
  deleted: Record<string, number>;
  errors: string[];
}

export interface CleanupOptions {
  /** Samo za testove: izvršava se poslije uzimanja lock-a, prije koraka (simulacija spore instance / greške). */
  afterLock?: () => Promise<void>;
  now?: () => number;
}

export async function runCleanup(client: Sql, opts: CleanupOptions = {}): Promise<CleanupResult> {
  const result: CleanupResult = { skipped: false, deleted: {}, errors: [] };
  const conn = await client.reserve();
  let locked = false;
  try {
    const [row] = await conn`SELECT pg_try_advisory_lock(${CLEANUP_LOCK_KEY}) AS ok`;
    locked = row?.ok === true;
    if (!locked) return { ...result, skipped: true };
    await opts.afterLock?.();
    const nowMs = (opts.now ?? Date.now)();
    const steps: [string, () => Promise<number>][] = [
      ['session', async () => (await conn`DELETE FROM session WHERE expires_at < now()`).count],
      ['verification', async () => (await conn`DELETE FROM verification WHERE expires_at < now()`).count],
      ['password_reset', async () => (await conn`DELETE FROM password_reset WHERE expires_at < now() OR used_at IS NOT NULL AND used_at < now() - interval '1 day'`).count],
      [
        'admin_invitation',
        async () =>
          (await conn`DELETE FROM admin_invitation WHERE LEAST(expires_at, COALESCE(accepted_at, expires_at), COALESCE(revoked_at, expires_at)) < now() - ${INVITATION_GRACE}::interval`).count,
      ],
      ['rate_limit', async () => (await conn`DELETE FROM rate_limit WHERE last_request < ${nowMs - MAX_WINDOW_SEC * 1000}`).count],
      ['audit_log', async () => Number((await conn`SELECT purge_audit_log(${AUDIT_RETENTION}::interval) AS n`)[0]?.n ?? 0)],
    ];
    for (const [name, step] of steps) {
      try {
        result.deleted[name] = await step();
      } catch (e) {
        result.errors.push(`${name}: ${e instanceof Error ? e.name : 'greška'}`); // jedan neuspjeli korak ne zaustavlja ostale
      }
    }
    return result;
  } finally {
    try {
      if (locked) await conn`SELECT pg_advisory_unlock(${CLEANUP_LOCK_KEY})`;
    } finally {
      conn.release();
    }
  }
}

const g = globalThis as typeof globalThis & { __acCleanup?: { timer: NodeJS.Timeout; running: boolean } };

/**
 * Pokreće raspored: prvi prolaz ubrzo poslije starta, zatim jednom na sat; bez preklapanja (ako prethodni traje, preskače),
 * greške se hvataju i loguju (bez detalja). Jedna inicijalizacija po procesu (i kroz dev HMR). Tajmer ne drži proces živim.
 */
export function startCleanupSchedule(getClient: () => Sql, opts: { intervalMs?: number; firstRunMs?: number } = {}): void {
  if (g.__acCleanup) return;
  const state = { timer: undefined as unknown as NodeJS.Timeout, running: false };
  const tick = async () => {
    if (state.running) return;
    state.running = true;
    try {
      const r = await runCleanup(getClient());
      if (!r.skipped) console.info('Cleanup:', JSON.stringify(r.deleted), r.errors.length ? `greške: ${r.errors.join(', ')}` : '');
    } catch (e) {
      console.error('Cleanup nije uspio:', e instanceof Error ? e.name : 'greška');
    } finally {
      state.running = false;
    }
  };
  const first = setTimeout(() => void tick(), opts.firstRunMs ?? 60_000);
  first.unref();
  state.timer = setInterval(() => void tick(), opts.intervalMs ?? CLEANUP_INTERVAL_MS);
  state.timer.unref();
  g.__acCleanup = state;
}

export function stopCleanupSchedule(): void {
  if (g.__acCleanup) clearInterval(g.__acCleanup.timer);
  g.__acCleanup = undefined;
}
