import { toNextJsHandler } from 'better-auth/next-js';
import { CLIENT_IP_HEADER, getAuth } from '@/lib/server/auth';
import { isAllowedAuthRoute } from '@/lib/server/auth-allowlist';
import { boundedRequest } from '@/lib/server/read-body';
import { clientIpFrom, parseTrustedProxies } from '@/lib/server/client-ip';

// Better Auth endpointi (prijava, odjava, reset). Rate limit po putanji koristi IP iz zaglavlja koje postavlja OVAJ
// handler (client-ip.ts): klijentsko `x-ac-client-ip` se uvijek prepisuje, a bez TRUSTED_PROXIES nema IP-a
// (jedan zajednički bucket po putanji).
export const dynamic = 'force-dynamic';

function withTrustedIp(req: Request): Request {
  const headers = new Headers(req.headers);
  headers.delete(CLIENT_IP_HEADER);
  const ip = clientIpFrom(req.headers.get('x-forwarded-for'), parseTrustedProxies(process.env.TRUSTED_PROXIES));
  if (ip) headers.set(CLIENT_IP_HEADER, ip);
  return new Request(req, { headers });
}

const notFound = () => new Response(JSON.stringify({ message: 'Not found' }), { status: 404, headers: { 'content-type': 'application/json', 'Cache-Control': 'no-store' } });

async function handle(req: Request, method: 'GET' | 'POST'): Promise<Response> {
  // Deny-by-default: samo spisak iz auth-allowlist.ts; tijelo se ne čita za odbijene rute.
  if (!isAllowedAuthRoute(method, new URL(req.url).pathname)) {
    void req.body?.cancel().catch(() => {});
    return notFound();
  }
  // Isti omotač kao javni endpointi: tijelo se čita uz limit bajtova i vremena prije nego što ga vidi Better Auth.
  const bounded = await boundedRequest(req);
  if (bounded instanceof Response) return bounded;
  const res = await toNextJsHandler(getAuth())[method](withTrustedIp(bounded));
  res.headers.set('Cache-Control', 'no-store');
  const retry = res.headers.get('x-retry-after');
  if (res.status === 429 && retry && !res.headers.has('retry-after')) res.headers.set('Retry-After', retry);
  return res;
}

export const GET = (req: Request) => handle(req, 'GET');
export const POST = (req: Request) => handle(req, 'POST');
