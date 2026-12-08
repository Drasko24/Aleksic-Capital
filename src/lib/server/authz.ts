import 'server-only';
import { headers as nextHeaders } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import type { StaffRole } from './auth-internal';
import { deleteSessionByToken } from './auth-internal';
import { getAuth, SESSION_MAX_AGE_SEC } from './auth';

// Autorizacija je deny-by-default i UVIJEK server-side (plan §5): svaka zaštićena stranica zove requireAdmin()/
// requireOwner(), svaki Route Handler je u adminRoute()/ownerRoute(), svaka Action u adminAction()/ownerAction().
// `proxy.ts` je samo UX preusmjerenje. Uloga dolazi isključivo iz reda korisnika u bazi, nikad iz zahtjeva.
export interface Staff {
  id: string;
  name: string;
  role: StaffRole;
  sessionId: string;
}

export class AccessDeniedError extends Error {
  constructor(readonly reason: 'unauthenticated' | 'forbidden') {
    super(reason === 'unauthenticated' ? 'Prijava je obavezna.' : 'Nemate dozvolu za ovu radnju.');
    this.name = 'AccessDeniedError';
  }
}

const isRole = (r: unknown): r is StaffRole => r === 'owner' || r === 'admin';

/**
 * Aktivna staff sesija ili null. Odbija: nepoznatu ulogu, deaktiviranog korisnika i sesiju stariju od 24 h po
 * `createdAt` (apsolutno, bez obzira na `expiresAt`); takva sesija se i briše.
 */
export async function getStaff(h?: Headers, now: number = Date.now()): Promise<Staff | null> {
  const auth = getAuth();
  const result = await auth.api.getSession({ headers: h ?? (await nextHeaders()) });
  if (!result) return null;
  const { session, user } = result as { session: { id: string; token: string; createdAt: Date | string }; user: { id: string; name: string; role?: unknown; banned?: unknown } };
  if (user.banned === true || !isRole(user.role)) return null;
  if (now - new Date(session.createdAt).getTime() >= SESSION_MAX_AGE_SEC * 1000) {
    await deleteSessionByToken(session.token);
    return null;
  }
  return { id: user.id, name: user.name, role: user.role, sessionId: session.id };
}

const rank: Record<StaffRole, number> = { admin: 1, owner: 2 };
const allows = (staff: Staff, level: 'admin' | 'owner') => rank[staff.role] >= rank[level];

// ---- Stranice -------------------------------------------------------------------------------------------------
/** Gost → /prijava. */
export async function requireAdmin(): Promise<Staff> {
  const staff = await getStaff();
  if (!staff) redirect('/prijava');
  return staff;
}

/** Gost → /prijava; admin → 404 (stranica za owner-a se ne otkriva). */
export async function requireOwner(): Promise<Staff> {
  const staff = await requireAdmin();
  if (!allows(staff, 'owner')) notFound();
  return staff;
}

// ---- Route Handleri ---------------------------------------------------------------------------------------------
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function allowedOrigins(): Set<string> {
  const origins = [process.env.BETTER_AUTH_URL, ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? '').split(',')]
    .map((s) => s?.trim())
    .filter((s): s is string => Boolean(s));
  return new Set(origins.map((o) => new URL(o).origin));
}

/** Mutirajući zahtjev mora imati Origin iz dozvoljenog skupa; bez Origin-a se odbija (CSRF). */
export function originError(req: Request): Response | null {
  if (!MUTATING.has(req.method)) return null;
  const origin = req.headers.get('origin');
  if (!origin || !allowedOrigins().has(origin)) return json({ error: 'forbidden_origin' }, 403);
  return null;
}

const json = (body: unknown, status: number) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

type RouteHandler<C> = (req: Request, staff: Staff, ctx: C) => Promise<Response> | Response;

function protectedRoute<C>(level: 'admin' | 'owner', handler: RouteHandler<C>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    const bad = originError(req);
    if (bad) return bad;
    const staff = await getStaff(req.headers);
    if (!staff) return json({ error: 'unauthenticated' }, 401);
    if (!allows(staff, level)) return json({ error: 'forbidden' }, 403);
    const res = await handler(req, staff, ctx);
    res.headers.set('Cache-Control', 'no-store');
    return res;
  };
}

export const adminRoute = <C = unknown>(handler: RouteHandler<C>) => protectedRoute('admin', handler);
export const ownerRoute = <C = unknown>(handler: RouteHandler<C>) => protectedRoute('owner', handler);

// ---- Server Actions ---------------------------------------------------------------------------------------------
function protectedAction<A extends unknown[], R>(level: 'admin' | 'owner', fn: (staff: Staff, ...args: A) => Promise<R>) {
  return async (...args: A): Promise<R> => {
    const staff = await getStaff();
    if (!staff) redirect('/prijava');
    if (!allows(staff, level)) throw new AccessDeniedError('forbidden');
    // Next za Server Actions upoređuje samo HOST iz Origin-a, ne i šemu (http na istom hostu prolazi). Zato se ovdje
    // dodatno traži tačan origin (šema + host + port) iz dozvoljenog skupa, isto kao kod Route Handlera.
    const origin = (await nextHeaders()).get('origin');
    if (!origin || !allowedOrigins().has(origin)) throw new AccessDeniedError('forbidden');
    return fn(staff, ...args);
  };
}

export const adminAction = <A extends unknown[], R>(fn: (staff: Staff, ...args: A) => Promise<R>) => protectedAction('admin', fn);
export const ownerAction = <A extends unknown[], R>(fn: (staff: Staff, ...args: A) => Promise<R>) => protectedAction('owner', fn);
