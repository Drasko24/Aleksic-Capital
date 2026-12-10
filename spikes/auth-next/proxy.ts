import { NextResponse, type NextRequest } from 'next/server';

// Matcher NE obuhvata /api/admin/photos: proxy bi buffer-ovao tijelo (podrazumijevano do 10 MB) i odsjekao ostatak.
export function proxy(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.set('x-spike-proxy', '1');
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ['/((?!api/admin/photos|_next/static|_next/image|favicon.ico).*)'] };
