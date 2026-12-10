import { after } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/server/db';
import { smtpAvailable } from '@/lib/server/mail';
import { ipLimitKey, json, limited, publicPost, readJsonBody, requestIp } from '@/lib/server/public-route';
import { consume, emailIpKey, emailKey } from '@/lib/server/rate-limit';
import { requestPasswordReset } from '@/lib/server/team';

// Javni endpoint: zahtjev za reset lozinke. Odgovor je ISTI za postojeći i nepostojeći nalog (ne otkriva email); mejl se
// šalje poslije odgovora, pa ni vrijeme odgovora ne odaje postojanje naloga.
export const dynamic = 'force-dynamic';

const Body = z.object({ email: z.string().trim().max(254).email() });
const MAIL_BOMB_LIMIT = { max: 6, windowSec: 60 * 60 };
const GENERIC = 'Ako nalog postoji, poslali smo link za novu lozinku. Link važi 30 minuta.';

export const POST = publicPost(async (req) => {
  const parsed = Body.safeParse(await readJsonBody(req));
  if (!parsed.success) return json({ error: 'invalid_request', message: 'Unesite ispravnu email adresu.' }, 400);
  const { email } = parsed.data;
  const blocked = await limited([
    [ipLimitKey(req, 'reset-request'), { max: 10, windowSec: 15 * 60 }],
    [emailIpKey('reset-request', email, requestIp(req)), { max: 3, windowSec: 15 * 60 }],
  ]);
  if (blocked) return blocked;
  if (!(await smtpAvailable())) return json({ error: 'mail_unavailable', message: 'Slanje mejla trenutno nije dostupno. Pokušajte ponovo za nekoliko minuta.' }, 503);
  // Zaštita od mail bombinga: poslije praga po emailu (svi IP-ovi) u satu mejl se ne šalje, a odgovor ostaje isti
  // generički (bez 429, pa ni napadač ni oracle ne saznaju ništa, a tuđa prijava/reset se ne zaključava).
  const perMail = await consume(getDb(), emailKey('reset-request-hour', email), MAIL_BOMB_LIMIT);
  if (!perMail.allowed) return json({ ok: true, message: GENERIC });
  after(async () => {
    try {
      await requestPasswordReset(getDb(), email);
    } catch (e) {
      console.error('Zahtjev za reset nije obrađen:', e instanceof Error ? e.name : 'greška');
    }
  });
  return json({ ok: true, message: GENERIC });
});
