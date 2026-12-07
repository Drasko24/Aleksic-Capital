import { timingSafeEqual } from 'node:crypto';
import { invalidateProperties } from '@/lib/server/cache-tags';

// SAMO ZA TESTOVE (tests/server/public-http.test.ts): poziva istu invalidaciju kao buduće mutacije.
// Isključen osim kad je proces pokrenut sa AC_TEST_HELPERS=1 i AC_TEST_TOKEN; inače 404 (kao da ruta ne postoji).
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const token = process.env.AC_TEST_TOKEN;
  if (process.env.AC_TEST_HELPERS !== '1' || !token) return new Response('Not found', { status: 404 });
  const given = Buffer.from(req.headers.get('x-test-token') ?? '');
  const expected = Buffer.from(token);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return new Response('Not found', { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { slugs?: unknown };
  const slugs = Array.isArray(body.slugs) ? body.slugs.filter((s): s is string => typeof s === 'string') : [];
  invalidateProperties(slugs);
  return Response.json({ ok: true });
}
