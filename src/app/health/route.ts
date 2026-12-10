import { getSql } from '@/lib/server/db';

// Healthcheck za Docker i site-deploy (infra: docs/site-contract.md): TAČNO 200 kad baza odgovara, 503 kad ne odgovara.
// Bez redirecta, bez detalja u tijelu (ni greške, ni verzije, ni adresa), bez keša. Odgovor stiže najkasnije za ~2 s:
// upit se prekida utrkom sa tajmerom (pauzirana baza ne odgovara, a pool bi čekao connect_timeout).
export const dynamic = 'force-dynamic';

const DB_TIMEOUT_MS = 1500;

async function databaseAnswers(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), DB_TIMEOUT_MS);
    });
    await Promise.race([getSql()`select 1`, timeout]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET() {
  const ok = await databaseAnswers();
  return new Response(ok ? 'ok' : 'unavailable', {
    status: ok ? 200 : 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
