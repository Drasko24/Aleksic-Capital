import { createHash } from 'node:crypto';
import { THEME_INIT_SCRIPT } from './theme/theme';

// Security zaglavlja (faza 8). HSTS i preusmjerenje na HTTPS NISU ovdje: to je posao edge-a (Caddy), vidi docs/handoff.md.
//
// CSP, dvije politike:
//  • JAVNI DIO je statički renderovan/keširan, pa nonce nije moguć (nonce traži dinamičko renderovanje svake stranice i
//    razbio bi keš). Next ubacuje inline bootstrap skripte čiji se sadržaj razlikuje po stranici, pa je jedino
//    'unsafe-inline' za skripte. Ograničenje je namjerno prihvaćeno; ublažavaju ga: nema korisničkog HTML-a u javnom
//    dijelu (React escapuje), `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`.
//  • ADMIN (/admin/*) je uvijek dinamički: nonce po zahtjevu (proxy.ts) bez 'unsafe-inline'. Jedina inline skripta koju
//    naš kod ubacuje (THEME_INIT_SCRIPT iz root layouta) dozvoljena je heš-om njenog tačnog sadržaja.
// Stilovi: <style>/<link> samo 'self' (CSS moduli su fajlovi). `style` ATRIBUTI moraju dozvoliti 'unsafe-inline' (style-src-attr):
// next/image ih ispisuje na svakoj slici (npr. color:transparent), pa bi bez toga logo i fotografije bili pokvareni (uočeno u browseru,
// e2e/security.spec.ts). Rizik je nizak: atribut ne može izvršiti skriptu, a elementi stilova ostaju zaključani.
// Dev (`next dev`) ne dobija CSP jer React/Next u dev-u traže eval.

export const THEME_SCRIPT_HASH = `'sha256-${createHash('sha256').update(THEME_INIT_SCRIPT).digest('base64')}'`;

const COMMON = [
  "default-src 'self'",
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
];

export const publicCsp = (): string => [...COMMON, "script-src 'self' 'unsafe-inline'"].join('; ');

export const adminCsp = (nonce: string): string => [...COMMON, `script-src 'self' 'nonce-${nonce}' ${THEME_SCRIPT_HASH}`].join('; ');

export const newNonce = (): string => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');

/** Zaglavlja za sve odgovore (bez CSP-a). */
export const BASE_SECURITY_HEADERS: { key: string; value: string }[] = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
];
