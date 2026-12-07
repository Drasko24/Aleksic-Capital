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
import { sendMail, smtpAvailable } from './mail';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, validatePassword, type PasswordOptions } from './password-policy';
import { consume, emailKey, type Limit } from './rate-limit';

type Db = PostgresJsDatabase<typeof schema>;

/** Apsolutno trajanje staff sesije (plan §5). Provjerava se i po `createdAt` (authz.ts), ne samo po `expiresAt`. */
export const SESSION_MAX_AGE_SEC = 24 * 60 * 60;
/** Zaglavlje koje postavlja SAMO naš route handler (client-ip.ts); Better Auth ga čita kao jedini izvor IP-a. */
export const CLIENT_IP_HEADER = 'x-ac-client-ip';

/** Limiti po putanji (Better Auth `customRules`, po IP-u) i po emailu (`consume`, ključ = hash emaila). */
export const PATH_LIMITS = {
  '/sign-in/email': { window: 60, max: 5 },
  '/request-password-reset': { window: 300, max: 3 },
  '/reset-password': { window: 300, max: 5 },
  '/change-password': { window: 300, max: 5 },
} as const;
export const EMAIL_LIMITS: Record<'sign-in' | 'reset-request', Limit> = {
  'sign-in': { max: 10, windowSec: 15 * 60 },
  'reset-request': { max: 3, windowSec: 15 * 60 },
};

export interface AuthOptions {
  db: Db;
  baseURL: string;
  secret: string;
  trustedOrigins?: string[];
  /** Zamjena za testove. */
  sendResetPassword?: (email: string, url: string) => Promise<void>;
  smtpCheck?: () => Promise<boolean>;
  password?: Pick<PasswordOptions, 'fetchImpl' | 'hibpEnabled' | 'timeoutMs'>;
}

const tooMany = (retryAfterSec: number) =>
  new APIError('TOO_MANY_REQUESTS', { message: 'Previše pokušaja. Pokušajte ponovo kasnije.' }, { 'Retry-After': String(retryAfterSec) });

export function createAuth(opts: AuthOptions) {
  const { db, baseURL } = opts;
  const secure = baseURL.startsWith('https://');
  const smtpCheck = opts.smtpCheck ?? smtpAvailable;
  const send = opts.sendResetPassword ?? ((email, url) => sendMail(email, 'Reset lozinke, Aleksić Capital', `Link za novu lozinku (važi 30 minuta):\n\n${url}\n\nAko niste tražili reset, zanemarite ovu poruku.`));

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
      resetPasswordTokenExpiresIn: 30 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await send(user.email, url);
      },
      onPasswordReset: async ({ user }) => {
        await audit(db, { action: 'auth.password.reset', actorId: user.id, entity: 'user', entityId: user.id });
      },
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
        switch (ctx.path) {
          case '/sign-in/email': {
            if (typeof body.email === 'string') {
              const r = await consume(db, emailKey('sign-in', body.email), EMAIL_LIMITS['sign-in']);
              if (!r.allowed) throw tooMany(r.retryAfterSec);
            }
            return;
          }
          case '/request-password-reset': {
            if (typeof body.email === 'string') {
              const r = await consume(db, emailKey('reset-request', body.email), EMAIL_LIMITS['reset-request']);
              if (!r.allowed) throw tooMany(r.retryAfterSec);
            }
            if (!(await smtpCheck())) throw new APIError('SERVICE_UNAVAILABLE', { message: 'Slanje mejla trenutno nije dostupno.' });
            return;
          }
          case '/reset-password':
            await checkNewPassword(body.newPassword);
            return;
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
