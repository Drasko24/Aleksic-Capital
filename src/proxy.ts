import { NextResponse, type NextRequest } from 'next/server';
import { adminCsp, newNonce } from '@/lib/security-headers';

// SAMO UX preusmjerenje: gost bez kolačića sesije ide na /prijava. Ovo NIJE autorizacija (kolačić se ne validira):
// svaka stranica, Action i Route Handler provjerava sesiju server-side (authz.ts).
// Matcher namjerno ne obuhvata /api/admin/photos (proxy bi buffer-ovao tijelo uploada, plan §15).
const COOKIES = ['ac.session_token', '__Secure-ac.session_token'];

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
  url.pathname = '/prijava';
  url.search = `?next=${encodeURIComponent(req.nextUrl.pathname)}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ['/admin/:path*'] };
