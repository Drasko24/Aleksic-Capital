import { createHash } from 'node:crypto';

// Politika lozinki (plan §5, §15.C): dužina, lista čestih, sadržaj emaila i HIBP (k-anonimnost: šalje se samo
// prvih 5 znakova SHA-1 heša). Servis nedostupan, timeout ili neispravan odgovor ZATVARAJU unos (fail-closed);
// namjerno isključenje je HIBP_ENABLED=false.
export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

export type PasswordProblem =
  | 'too_short'
  | 'too_long'
  | 'common'
  | 'contains_email'
  | 'pwned'
  | 'hibp_unavailable'
  | 'hibp_invalid_response';

export const PASSWORD_MESSAGES: Record<PasswordProblem, string> = {
  too_short: `Lozinka mora imati najmanje ${MIN_PASSWORD_LENGTH} znakova.`,
  too_long: `Lozinka može imati najviše ${MAX_PASSWORD_LENGTH} znakova.`,
  common: 'Ova lozinka je previše uobičajena. Izaberite drugu.',
  contains_email: 'Lozinka ne smije sadržati vaš email.',
  pwned: 'Ova lozinka se pojavljuje u javno poznatim curenjima podataka. Izaberite drugu.',
  hibp_unavailable: 'Provjera lozinke trenutno nije dostupna. Pokušajte ponovo za nekoliko minuta.',
  hibp_invalid_response: 'Provjera lozinke trenutno nije dostupna. Pokušajte ponovo za nekoliko minuta.',
};

export type PasswordCheck = { ok: true } | { ok: false; code: PasswordProblem; message: string };

const COMMON = new Set(
  `password password1 password12 password123 passw0rd p@ssw0rd p@ssword 1234567890 12345678910 123456789012
  qwertyuiop qwerty123456 qwertyuiop123 1q2w3e4r5t 1qaz2wsx3edc abcdefghij abcd1234567 iloveyou123 letmein1234
  welcome123 welcome1234 administrator admin12345 admin123456 changeme123 trustno1234 0987654321 0000000000
  1111111111 aaaaaaaaaa zaq12wsx1234 sifra12345 lozinka123 lozinka1234 montenegro1 crnagora123 podgorica123
  aleksic123 aleksiccapital capital1234 nekretnine1 nekretnine123`
    .split(/\s+/)
    .filter(Boolean),
);

const normalizeForCommon = (p: string) => p.toLowerCase().replace(/[^a-z0-9@]/g, '');

export interface PasswordOptions {
  /** Email naloga (ako je poznat): lozinka ga ne smije sadržati. */
  email?: string | undefined;
  /** Ugrađeno za testove. Default je globalni fetch. */
  fetchImpl?: typeof fetch;
  /** Default: HIBP_ENABLED !== 'false'. */
  hibpEnabled?: boolean;
  timeoutMs?: number;
}

const fail = (code: PasswordProblem): PasswordCheck => ({ ok: false, code, message: PASSWORD_MESSAGES[code] });

export function checkLocalRules(password: string, email?: string): PasswordCheck {
  if (password.length < MIN_PASSWORD_LENGTH) return fail('too_short');
  if (password.length > MAX_PASSWORD_LENGTH) return fail('too_long');
  if (COMMON.has(normalizeForCommon(password))) return fail('common');
  const local = email?.split('@')[0]?.toLowerCase();
  if (email && (password.toLowerCase().includes(email.toLowerCase()) || (local && local.length >= 4 && password.toLowerCase().includes(local)))) {
    return fail('contains_email');
  }
  return { ok: true };
}

/** Provjera protiv HIBP Pwned Passwords range API-ja. `{ pwned }` ili problem. */
export async function checkHibp(
  password: string,
  { fetchImpl = fetch, timeoutMs = 3000 }: Pick<PasswordOptions, 'fetchImpl' | 'timeoutMs'> = {},
): Promise<PasswordCheck> {
  const sha1 = createHash('sha1').update(password).digest('hex').toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);
  let body: string;
  try {
    const res = await fetchImpl(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'aleksic-capital-admin' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return fail('hibp_unavailable');
    body = await res.text();
  } catch {
    return fail('hibp_unavailable'); // timeout, mreža, DNS
  }
  const lines = body.split(/\r?\n/).filter(Boolean);
  if (lines.length === 0 || !lines.every((l) => /^[0-9A-F]{35}:\d+$/i.test(l))) return fail('hibp_invalid_response');
  for (const line of lines) {
    const [s, count] = line.split(':') as [string, string];
    if (s.toUpperCase() === suffix && Number(count) > 0) return fail('pwned'); // padding unosi imaju count 0
  }
  return { ok: true };
}

export async function validatePassword(password: string, opts: PasswordOptions = {}): Promise<PasswordCheck> {
  const local = checkLocalRules(password, opts.email);
  if (!local.ok) return local;
  const enabled = opts.hibpEnabled ?? process.env.HIBP_ENABLED !== 'false';
  if (!enabled) return { ok: true };
  return checkHibp(password, opts);
}
