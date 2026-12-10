import { z } from 'zod';
import { tokenIpKey } from '@/lib/server/rate-limit';
import { getDb } from '@/lib/server/db';
import { ipLimitKey, json, limited, publicPost, readJsonBody, requestIp } from '@/lib/server/public-route';
import { acceptInvitation } from '@/lib/server/team';
import { isTokenShape } from '@/lib/server/tokens';

// Javni endpoint: prihvatanje pozivnice (token iz fragmenta linka + email + ime + lozinka). Uloga se NE čita iz zahtjeva.
export const dynamic = 'force-dynamic';

const Body = z.object({
  token: z.string().refine(isTokenShape),
  email: z.string().trim().max(254).email(),
  name: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(256),
});

const INVALID = 'Pozivnica nije važeća za ovu adresu, istekla je ili je već iskorišćena. Zamolite vlasnika da je pošalje ponovo.';

export const POST = publicPost(async (req) => {
  const raw = await readJsonBody(req);
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json({ error: 'invalid_request', message: 'Popunite sva polja ispravno.' }, 400);
  const { token, email, name, password } = parsed.data;
  const blocked = await limited([
    [ipLimitKey(req, 'invite-accept'), { max: 20, windowSec: 15 * 60 }],
    [tokenIpKey('invite-accept', token, requestIp(req)), { max: 10, windowSec: 15 * 60 }], // po tokenu+IP, ne po emailu: tuđi pokušaji ne zaključavaju pozivnicu
  ]);
  if (blocked) return blocked;
  const result = await acceptInvitation(getDb(), { token, email, name, password });
  if (result.ok) return json({ ok: true }, 201);
  if (result.reason === 'password') return json({ error: 'password', message: result.message }, 400);
  return json({ error: 'invalid_invitation', message: INVALID }, 400);
});
