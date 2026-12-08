import { NextResponse, type NextRequest } from 'next/server';

// SAMO UX preusmjerenje: gost bez kolačića sesije ide na /prijava. Ovo NIJE autorizacija (kolačić se ne validira):
// svaka stranica, Action i Route Handler provjerava sesiju server-side (authz.ts).
// Matcher namjerno ne obuhvata /api/admin/photos (proxy bi buffer-ovao tijelo uploada, plan §15).
const COOKIES = ['ac.session_token', '__Secure-ac.session_token'];

export function proxy(req: NextRequest) {
  if (COOKIES.some((name) => req.cookies.has(name))) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = '/prijava';
  url.search = `?next=${encodeURIComponent(req.nextUrl.pathname)}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ['/admin/:path*'] };
