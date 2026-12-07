import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '@/db/schema';
import { createAuth, type AuthOptions } from '@/lib/server/auth';
import { createCredentialUser, type StaffRole } from '@/lib/server/auth-internal';
import { testUrls } from '../db/guard';
import { TEST_SECRET } from './next-server';

export const STRONG = 'Zlatna-Obala-7391-kvartal';
export const DOMAIN = 'p4test.invalid';
export const emailOf = (name: string) => `${name}@${DOMAIN}`;

export function connect() {
  const urls = testUrls();
  const app = postgres(urls.app, { max: 4, connect_timeout: 5, onnotice: () => {} });
  const owner = postgres(urls.owner, { max: 1, connect_timeout: 5, onnotice: () => {} });
  return { app, owner, db: drizzle(app, { schema }) };
}

export type Env = ReturnType<typeof connect>;

export function makeAuth(env: Env, overrides: Partial<AuthOptions> = {}, baseURL = 'http://localhost:3999') {
  const sent: { email: string; url: string }[] = [];
  const auth = createAuth({
    db: env.db,
    baseURL,
    secret: TEST_SECRET,
    sendResetPassword: async (email, url) => void sent.push({ email, url }),
    smtpCheck: async () => true,
    password: { hibpEnabled: false },
    ...overrides,
  });
  return { auth, sent, baseURL };
}

export async function makeUser(auth: ReturnType<typeof makeAuth>['auth'], name: string, role: StaffRole, password = STRONG) {
  return createCredentialUser({ email: emailOf(name), name, role, password }, { ctx: await auth.$context, password: { hibpEnabled: false } });
}

let ipCounter = 10;
export const freshIp = () => `10.44.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;

/** Prijava kroz `auth.handler` (primjenjuje rate limit i hookove). Vraća Response i kolačić za naredne zahtjeve. */
export async function signIn(h: ReturnType<typeof makeAuth>, email: string, password: string, ip = freshIp()) {
  const res = await h.auth.handler(
    new Request(`${h.baseURL}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: h.baseURL, 'x-ac-client-ip': ip },
      body: JSON.stringify({ email, password }),
    }),
  );
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  return { res, cookie, headers: new Headers({ cookie, origin: h.baseURL }) };
}

export async function cleanTestData(env: Env) {
  const ids = (await env.owner`SELECT id FROM "user" WHERE email LIKE ${'%@' + DOMAIN}`).map((r) => r.id as string);
  if (ids.length) await env.owner`DELETE FROM audit_log WHERE actor_id IN ${env.owner(ids)}`;
  await env.owner`DELETE FROM audit_log WHERE action LIKE 'auth.%' AND actor_id IS NULL AND at > now() - interval '1 hour'`;
  await env.owner`DELETE FROM "user" WHERE email LIKE ${'%@' + DOMAIN}`;
  await env.owner`DELETE FROM rate_limit WHERE key LIKE 'email:%' OR key LIKE '%|/%'`;
}
