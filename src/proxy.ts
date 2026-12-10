import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE_NAMES as COOKIES } from '@/lib/session-cookie';
import { adminCsp, newNonce } from '@/lib/security-headers';

// SAMO UX: gost bez ikakvog kolačića sesije dobija 404 (putanja prijave se ne otkriva i ne preusmjerava automatski; prijava je
// samo na /adminSs koju osoblje zna). Ovo NIJE autorizacija (kolačić se ne validira):
// svaka stranica, Action i Route Handler provjerava sesiju server-side (authz.ts).
// Matcher namjerno ne obuhvata /api/admin/photos (proxy bi buffer-ovao tijelo uploada, plan §15).

/** Admin stranice su uvijek dinamičke: CSP sa nonce-om po zahtjevu (Next ga čita iz zaglavlja zahtjeva i dodaje svojim skriptama). */
function withAdminCsp(req: NextRequest) {
  if (process.env.NODE_ENV !== 'production') return NextResponse.next(); // dev traži eval
  const csp = adminCsp(newNonce());
  const headers = new Headers(req.headers);
  headers.set('content-security-policy', csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set('Content-Security-Policy', csp);
  return res;
}

export function proxy(req: NextRequest) {
  if (COOKIES.some((name) => req.cookies.has(name))) return withAdminCsp(req);
  const url = req.nextUrl.clone();
  url.pathname = '/nema-stranice';
  url.search = '';
  return NextResponse.rewrite(url, { status: 404 });
}

export const config = { matcher: ['/admin/:path*'] };
