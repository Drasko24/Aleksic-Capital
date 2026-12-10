import 'server-only';
import nodemailer, { type Transporter } from 'nodemailer';

// SMTP iz okruženja (lokalno Mailpit). Mejl se šalje samo iz server koda; sadržaj mejla, adrese i tokeni se nikad ne loguju.
let transporter: Transporter | undefined;

const LOCAL_SMTP_HOSTS = new Set(['', 'mailpit', 'localhost', '127.0.0.1', '::1', '[::1]']);

/** Host se dobija PARSIRANJEM URL-a (ne podudaranjem teksta), pa `http://localhost.evil.me` ili `http://x@evil.me` ne prolaze. */
export function isLocalOrigin(url: string | undefined): boolean {
  try {
    const host = new URL(url ?? '').hostname;
    return host === 'localhost' || host === '127.0.0.1';
  } catch {
    return false;
  }
}

const PRIVATE_IPV4 = /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;

/**
 * Lokalna ILI LAN adresa (privatni IPv4 literal), samo za `npm run start:lan` (ručni test sa telefona na produkcijskom
 * buildu). Host se parsira iz URL-a; domena nikad ne prolazi, pa pravi javni origin ne može aktivirati lokalne izuzetke.
 */
export function isLocalOrLanOrigin(url: string | undefined): boolean {
  if (isLocalOrigin(url)) return true;
  try {
    return PRIVATE_IPV4.test(new URL(url ?? '').hostname);
  } catch {
    return false;
  }
}

/**
 * Start-guard (plan, faza 7): u produkciji (`NODE_ENV=production`) SMTP host ne smije biti prazan, `mailpit`, `localhost`
 * ni `127.0.0.1`. Lokalni test produkcijskog builda (`next start` u testovima) to izričito dozvoljava sa
 * `AC_ALLOW_LOCAL_SMTP=1`, ali SAMO kad je host iz `BETTER_AUTH_URL` localhost, 127.0.0.1 ili privatni LAN IPv4 (start:lan); inače se varijabla ignoriše.
 * Nikad se ne postavlja u pravom okruženju.
 */
export function assertMailConfig(env: Record<string, string | undefined> = process.env): void {
  if (env.NODE_ENV !== 'production') return;
  if (env.AC_ALLOW_LOCAL_SMTP === '1' && isLocalOrLanOrigin(env.BETTER_AUTH_URL)) return;
  const host = (env.SMTP_HOST ?? '').trim().toLowerCase();
  if (LOCAL_SMTP_HOSTS.has(host)) {
    throw new Error('SMTP_HOST u produkciji ne smije biti prazan, mailpit, localhost ni 127.0.0.1. Postavite pravi SMTP server.');
  }
}

/**
 * Opcije SMTP transporta. U produkciji port 587 sa `SMTP_SECURE=false` MORA preći na STARTTLS (`requireTLS`: bez TLS-a se
 * ne šalje ništa, ni lozinka ni poruka) uz provjeru certifikata servera (`rejectUnauthorized`). Lokalni Mailpit nema TLS:
 * izuzetak je samo izričiti `AC_ALLOW_LOCAL_SMTP=1` (start-guard ga ionako dozvoljava samo uz localhost/LAN), a van
 * produkcije (dev) TLS se ne traži. `SMTP_SECURE=true` je implicitni TLS (port 465).
 */
export function smtpTransportOptions(env: Record<string, string | undefined> = process.env) {
  const host = env.SMTP_HOST || 'localhost';
  const implicitTls = env.SMTP_SECURE === 'true';
  const requireTls = env.NODE_ENV === 'production' && !implicitTls && !(env.AC_ALLOW_LOCAL_SMTP === '1' && isLocalOrLanOrigin(env.BETTER_AUTH_URL));
  return {
    host,
    port: Number(env.SMTP_PORT ?? 1025),
    secure: implicitTls,
    ...(requireTls ? { requireTLS: true } : {}),
    ...(requireTls || implicitTls ? { tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' as const, servername: host } } : {}),
    ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS ?? '' } } : {}),
    connectionTimeout: 3000,
    greetingTimeout: 3000,
    socketTimeout: 5000,
  };
}

function getTransporter(): Transporter {
  transporter ??= nodemailer.createTransport(smtpTransportOptions());
  return transporter;
}

/** Tačan javni origin iz `BETTER_AUTH_URL`. Linkovi u mejlovima se NIKAD ne grade iz `Host`/`Origin` zaglavlja zahtjeva. */
export function appOrigin(env: Record<string, string | undefined> = process.env): string {
  const url = env.BETTER_AUTH_URL;
  if (!url) throw new Error('BETTER_AUTH_URL nije postavljen');
  return new URL(url).origin;
}

export const invitationLink = (token: string, origin = appOrigin()) => `${origin}/pozivnica#t=${token}`;
export const resetLink = (token: string, origin = appOrigin()) => `${origin}/reset-lozinke#t=${token}`;

/** Sažetak greške slanja BEZ adrese i tokena (nodemailer poruke znaju sadržati adresu primaoca). */
export function describeMailError(e: unknown): string {
  const err = e as { name?: unknown; code?: unknown; responseCode?: unknown } | null;
  const parts = [typeof err?.name === 'string' ? err.name : 'Error'];
  if (typeof err?.code === 'string' && /^[A-Z0-9_]{2,32}$/.test(err.code)) parts.push(err.code);
  if (typeof err?.responseCode === 'number') parts.push(String(err.responseCode));
  return parts.join(' ');
}

export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  await getTransporter().sendMail({
    from: process.env.MAIL_FROM ?? 'Aleksić Capital <no-reply@localhost>',
    ...(process.env.MAIL_REPLY_TO ? { replyTo: process.env.MAIL_REPLY_TO } : {}),
    to,
    subject,
    text,
  });
}

export const invitationMail = (link: string, inviterName: string) => ({
  subject: 'Pozivnica za administraciju, Aleksić Capital',
  text: `${inviterName} vas poziva da se pridružite timu Aleksić Capital.\n\nPrihvatite pozivnicu (važi 48 sati, može se iskoristiti jednom):\n\n${link}\n\nAko ne očekujete ovu poruku, zanemarite je.`,
});

export const resetMail = (link: string) => ({
  subject: 'Reset lozinke, Aleksić Capital',
  text: `Link za novu lozinku (važi 30 minuta, može se iskoristiti jednom):\n\n${link}\n\nAko niste tražili reset, zanemarite ovu poruku.`,
});

/** Provjera dostupnosti SMTP-a prije putanja koje šalju mejl (plan §5). */
export async function smtpAvailable(): Promise<boolean> {
  try {
    await getTransporter().verify();
    return true;
  } catch {
    return false;
  }
}
