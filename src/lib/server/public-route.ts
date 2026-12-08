import 'server-only';
import { createHash } from 'node:crypto';
import { originError } from './authz';
import { clientIpFrom, parseTrustedProxies } from './client-ip';
import { consume, type Limit } from './rate-limit';
import { getDb } from './db';
import { boundedRequest } from './read-body';

// Javni (neprijavljeni) mutirajući endpointi: pozivnica, zahtjev za reset i reset lozinke. Nema sesije, pa štite: tačan
// Origin (CSRF), rate limit po IP-u i po emailu (u bazi), ograničenu veličinu tijela i jednak odgovor za nepostojeće stvari.
export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

/** Tijelo je već ograničeno i pročitano u `publicPost` (boundedRequest), pa je ovdje bezbjedno parsirati. */
export async function readJsonBody(req: Request): Promise<Record<string, unknown> | null> {
  const text = await req.text().catch(() => '');
  if (!text) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Ključ za limit po IP-u: adresa se hešira; bez pouzdanog IP-a (nema TRUSTED_PROXIES) svi dijele jedan bucket po putanji. */
export function ipLimitKey(req: Request, scope: string): string {
  const ip = clientIpFrom(req.headers.get('x-forwarded-for'), parseTrustedProxies(process.env.TRUSTED_PROXIES));
  return `ip:${scope}:${ip ? createHash('sha256').update(ip).digest('hex') : 'shared'}`;
}

export const tooManyRequests = (retryAfterSec: number) =>
  json({ error: 'rate_limited', message: 'Previše pokušaja. Pokušajte ponovo kasnije.' }, 429, { 'Retry-After': String(retryAfterSec) });

/** Prvi prekoračen limit daje 429; ostali se ne troše. */
export async function limited(keys: [string, Limit][]): Promise<Response | null> {
  const db = getDb();
  for (const [key, limit] of keys) {
    const r = await consume(db, key, limit);
    if (!r.allowed) return tooManyRequests(r.retryAfterSec);
  }
  return null;
}

/** Omotač: Origin provjera + hvatanje neočekivanih grešaka (bez curenja detalja i tokena u odgovor/log). */
export function publicPost(handler: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const bad = originError(req);
    if (bad) return bad;
    try {
      const bounded = await boundedRequest(req);
      if (bounded instanceof Response) return bounded;
      return await handler(bounded);
    } catch (e) {
      console.error('Javni endpoint nije uspio:', e instanceof Error ? e.name : 'greška');
      return json({ error: 'server_error', message: 'Došlo je do greške. Pokušajte ponovo.' }, 500);
    }
  };
}
