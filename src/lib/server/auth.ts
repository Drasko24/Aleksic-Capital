import 'server-only';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware, getSessionFromCtx } from 'better-auth/api';
import { nextCookies } from 'better-auth/next-js';
import { eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as authSchema from '@/db/auth-schema';
import type * as schema from '@/db/schema';
import { audit } from './audit';
import { getDb } from './db';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, validatePassword, type PasswordOptions } from './password-policy';
import { consume, emailIpKey, emailKey, ipKey, normalizeEmail, type Limit } from './rate-limit';

type Db = PostgresJsDatabase<typeof schema>;

/** Apsolutno trajanje staff sesije (plan §5). Provjerava se i po `createdAt` (authz.ts), ne samo po `expiresAt`. */
export const SESSION_MAX_AGE_SEC = 24 * 60 * 60;
/** Zaglavlje koje postavlja SAMO naš route handler (client-ip.ts); Better Auth ga čita kao jedini izvor IP-a. */
export const CLIENT_IP_HEADER = 'x-ac-client-ip';

/** Limiti po putanji (Better Auth `customRules`, po IP-u) i po emailu (`consume`, ključ = hash emaila). */
export const PATH_LIMITS = {
  '/sign-in/email': { window: 60, max: 5 },
  '/change-password': { window: 300, max: 5 },
} as const;
// Prijava (nalaz 3, bez tvrde blokade po samom emailu): ključ email+IP, poseban limit po IP-u (password spraying
// preko mnogo emailova) i brojač neuspjeha po emailu preko svih IP-ova, koji NE blokira nego samo upozorava (audit).
// Rezidualni rizik: distribuiran napad sa mnogo IP adresa ne zaključava nalog, ali ni ovaj limit ga ne zaustavlja;
// brani ga jaka lozinka (politika + HIBP) i alarm u audit-u.
export const SIGN_IN_LIMITS: Record<'emailIp' | 'ip' | 'failuresPerEmail', Limit> = {
  emailIp: { max: 10, windowSec: 15 * 60 },
  ip: { max: 40, windowSec: 15 * 60 },
  failuresPerEmail: { max: 20, windowSec: 60 * 60 },
};

export interface AuthOptions {
  db: Db;
  baseURL: string;
  secret: string;
  trustedOrigins?: string[];
  password?: Pick<PasswordOptions, 'fetchImpl' | 'hibpEnabled' | 'timeoutMs'>;
}

const tooMany = (retryAfterSec: number) =>
  new APIError('TOO_MANY_REQUESTS', { message: 'Previše pokušaja. Pokušajte ponovo kasnije.' }, { 'Retry-After': String(retryAfterSec) });

/** IP koji je postavio NAŠ handler (client-ip.ts); null = nepoznat (bez TRUSTED_PROXIES). */
function requestIpOf(ctx: { headers?: Headers; request?: Request }): string | null {
  return ctx.headers?.get(CLIENT_IP_HEADER) ?? ctx.request?.headers.get(CLIENT_IP_HEADER) ?? null;
}

/**
 * Neuspjesi za JEDAN email (svi IP-ovi) iznad praga u satu daju JEDAN audit događaj po satu i nalogu. Brojač je
 * po emailu (heš), a događaj se piše samo za stvaran nalog, pa napadač nasumičnim emailovima ne može napumpati audit_log.
 */
async function alertOnRepeatedFailures(db: Db, email: unknown, status: number) {
  if (typeof email !== 'string' || status !== 401) return;
  const r = await consume(db, emailKey('sign-in-fail-hour', email), SIGN_IN_LIMITS.failuresPerEmail);
  if (r.count !== SIGN_IN_LIMITS.failuresPerEmail.max) return;
  const [u] = await db.select({ id: authSchema.user.id }).from(authSchema.user).where(eq(authSchema.user.email, normalizeEmail(email))).limit(1);
  if (u) await audit(db, { action: 'auth.login.repeated_failures', entity: 'user', entityId: u.id, details: { failures: r.count, windowMin: SIGN_IN_LIMITS.failuresPerEmail.windowSec / 60 } });
}

export function createAuth(opts: AuthOptions) {
  const { db, baseURL } = opts;
  const secure = baseURL.startsWith('https://');

  async function checkNewPassword(password: unknown, email?: string) {
    if (typeof password !== 'string') return;
    const r = await validatePassword(password, { ...opts.password, email });
    if (!r.ok) throw new APIError('BAD_REQUEST', { message: r.message, code: `PASSWORD_${r.code.toUpperCase()}` });
  }

  return betterAuth({
    appName: 'Aleksić Capital',
    secret: opts.secret,
    baseURL,
    trustedOrigins: [baseURL, ...(opts.trustedOrigins ?? [])],
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: authSchema.user,
        session: authSchema.session,
        account: authSchema.account,
        verification: authSchema.verification,
        rateLimit: authSchema.rateLimit,
      },
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true, // nalozi nastaju samo kroz auth-internal.ts (CLI, pozivnica)
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      // Reset lozinke NIJE Better Auth tok (njegov token ima ~143 bita): vidi team.ts (`requestPasswordReset`, `completePasswordReset`).
      // Bez `sendResetPassword` su njegovi /request-password-reset i /reset-password neupotrebljivi.
    },
    user: {
      additionalFields: {
        // Uloga i status nikad iz ulaza (`input: false`): mijenjaju se samo serverskim kodom.
        role: { type: 'string', required: false, defaultValue: 'admin', input: false },
        banned: { type: 'boolean', required: false, defaultValue: false, input: false },
      },
    },
    session: {
      expiresIn: SESSION_MAX_AGE_SEC,
      updateAge: SESSION_MAX_AGE_SEC,
      disableSessionRefresh: true, // aktivnost ne produžava sesiju: 24 h je apsolutno
      cookieCache: { enabled: false },
    },
    rateLimit: { enabled: true, storage: 'database', window: 60, max: 100, customRules: { ...PATH_LIMITS } },
    advanced: {
      cookiePrefix: 'ac',
      useSecureCookies: secure,
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', path: '/', secure },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const [u] = await db.select({ banned: authSchema.user.banned }).from(authSchema.user).where(eq(authSchema.user.id, session.userId)).limit(1);
            if (!u || u.banned) throw new APIError('FORBIDDEN', { message: 'Nalog je deaktiviran.' });
          },
          after: async (session) => {
            await audit(db, { action: 'auth.login.succeeded', actorId: session.userId, entity: 'user', entityId: session.userId });
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const body = (ctx.body ?? {}) as Record<string, unknown>;
        // Reset lozinke je vlastiti tok (team.ts). Originalne rute se odbijaju bez obzira na stanje baze (npr. zaostao `verification` red).
        if (/^\/(request-password-reset|forget-password|reset-password)(\/|$)/.test(ctx.path ?? '')) throw new APIError('NOT_FOUND', { message: 'Not found' });
        switch (ctx.path) {
          case '/sign-in/email': {
            if (typeof body.email === 'string') {
              const ip = requestIpOf(ctx);
              const byIp = await consume(db, ipKey('sign-in', ip), SIGN_IN_LIMITS.ip);
              if (!byIp.allowed) throw tooMany(byIp.retryAfterSec);
              const r = await consume(db, emailIpKey('sign-in', body.email, ip), SIGN_IN_LIMITS.emailIp);
              if (!r.allowed) throw tooMany(r.retryAfterSec);
            }
            return;
          }
          case '/change-password': {
            const session = await getSessionFromCtx(ctx);
            await checkNewPassword(body.newPassword, session?.user.email);
            // Promjena lozinke uvijek odjavljuje sve ostale sesije (plan §5).
            return { context: { ...ctx, body: { ...body, revokeOtherSessions: true } } };
          }
          case '/set-password':
            await checkNewPassword(body.newPassword);
            return;
          case '/sign-out': {
            const session = await getSessionFromCtx(ctx);
            if (session) await audit(db, { action: 'auth.logout', actorId: session.user.id, entity: 'user', entityId: session.user.id });
            return;
          }
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const returned = ctx.context.returned;
        if (ctx.path === '/sign-in/email' && returned instanceof APIError) {
          await audit(db, { action: 'auth.login.failed', details: { reason: String(returned.body?.code ?? returned.status) } });
          await alertOnRepeatedFailures(db, (ctx.body as { email?: unknown } | undefined)?.email, returned.statusCode);
        }
        if (ctx.path === '/change-password' && !(returned instanceof APIError)) {
          const id = ctx.context.session?.user.id ?? ctx.context.newSession?.user.id;
          if (id) await audit(db, { action: 'auth.password.changed', actorId: id, entity: 'user', entityId: id });
        }
      }),
    },
    // nextCookies mora biti zadnji plugin.
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** Auth instanca nad transakcionim klijentom: `internalAdapter` piše u istu transakciju (atomično kreiranje naloga, reset). */
export function createAuthForDb(db: Db): Auth {
  const secret = process.env.BETTER_AUTH_SECRET;
  const baseURL = process.env.BETTER_AUTH_URL;
  if (!secret || !baseURL) throw new Error('BETTER_AUTH_SECRET i BETTER_AUTH_URL moraju biti postavljeni (vidi .env.example)');
  return createAuth({ db, baseURL, secret });
}

const g = globalThis as typeof globalThis & { __acAuth?: Auth };

/** Auth instanca procesa. Lazy: `next build` ne smije tražiti bazu ni tajne. */
export function getAuth(): Auth {
  if (!g.__acAuth) {
    const secret = process.env.BETTER_AUTH_SECRET;
    const baseURL = process.env.BETTER_AUTH_URL;
    if (!secret || !baseURL) throw new Error('BETTER_AUTH_SECRET i BETTER_AUTH_URL moraju biti postavljeni (vidi .env.example)');
    g.__acAuth = createAuth({
      db: getDb(),
      baseURL,
      secret,
      trustedOrigins: (process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    });
  }
  return g.__acAuth;
}
