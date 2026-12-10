import 'server-only';
import { parseTrustedProxies } from './client-ip';
import { assertMailConfig, isLocalOrLanOrigin } from './mail';

/**
 * Produkcija (`NODE_ENV=production`) ne starta bez `TRUSTED_PROXIES` (nalaz 7): bez njega nema IP-a klijenta, pa svi dijele
 * jedan bucket po putanji i jedan klijent zaključava prijavu svima. Izuzetak je izričita lokalna test konfiguracija
 * `AC_ALLOW_NO_TRUSTED_PROXIES=1`, i to SAMO kad je `BETTER_AUTH_URL` localhost/127.0.0.1 ili privatni LAN IPv4 literal (start:lan; inače se ignoriše; nikad u
 * pravom okruženju). Neispravan unos baca grešku pri parsiranju. NAPOMENA: `TRUSTED_PROXIES` NE zamjenjuje mrežnu
 * izolaciju: aplikacija mora biti dostupna samo preko reverse proxyja (docs/handoff.md).
 */
export function assertProxyConfig(env: Record<string, string | undefined> = process.env): void {
  if (env.NODE_ENV !== 'production') return;
  if (parseTrustedProxies(env.TRUSTED_PROXIES).entries.length > 0) return;
  if (env.AC_ALLOW_NO_TRUSTED_PROXIES === '1' && isLocalOrLanOrigin(env.BETTER_AUTH_URL)) return;
  throw new Error('TRUSTED_PROXIES u produkciji ne smije biti prazan (IP adresa/CIDR reverse proxyja). Bez njega rate limit nema IP klijenta.');
}

/** Pri startu servera: nevaljana konfiguracija mejla ili proxyja ZAUSTAVLJA proces (inače bi Next ostao živ i radio nebezbjedno). */
export function runStartGuard(exit: (code: number) => never = (code) => process.exit(code), env: Record<string, string | undefined> = process.env): void {
  try {
    assertMailConfig(env);
  } catch (e) {
    console.error(`Start odbijen: ${e instanceof Error ? e.message : 'nevaljana konfiguracija mejla'}`);
    exit(1);
  }
  try {
    assertProxyConfig(env);
  } catch (e) {
    console.error(`Start odbijen: ${e instanceof Error ? e.message : 'nevaljana konfiguracija proxyja'}`);
    exit(1);
  }
}
