import { z } from 'zod';
import { getDb } from '@/lib/server/db';
import { ipLimitKey, json, limited, publicPost, readJsonBody } from '@/lib/server/public-route';
import { completePasswordReset } from '@/lib/server/team';
import { isTokenShape } from '@/lib/server/tokens';

// Javni endpoint: nova lozinka sa tokenom iz fragmenta linka. Token je jednokratan i važi 30 minuta; uspjeh odjavljuje sve sesije.
export const dynamic = 'force-dynamic';

const Body = z.object({ token: z.string().refine(isTokenShape), newPassword: z.string().min(1).max(256) });
const INVALID = 'Link za reset nije važeći, istekao je ili je već iskorišćen. Zatražite novi.';

export const POST = publicPost(async (req) => {
  const parsed = Body.safeParse(await readJsonBody(req));
  if (!parsed.success) return json({ error: 'invalid_request', message: INVALID }, 400);
  const blocked = await limited([[ipLimitKey(req, 'reset-complete'), { max: 20, windowSec: 15 * 60 }]]);
  if (blocked) return blocked;
  const result = await completePasswordReset(getDb(), { token: parsed.data.token, newPassword: parsed.data.newPassword });
  if (result.ok) return json({ ok: true });
  if (result.reason === 'password') return json({ error: 'password', message: result.message }, 400);
  return json({ error: 'invalid_token', message: INVALID }, 400);
});
