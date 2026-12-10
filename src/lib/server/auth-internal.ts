import 'server-only';
import { getDb } from './db';
import { audit } from './audit';
import { getAuth, type Auth } from './auth';
import { normalizeEmail } from './rate-limit';
import { validatePassword, type PasswordOptions } from './password-policy';

// JEDINO mjesto koje dira interni API Better Auth-a (`auth.$context`, `internalAdapter`, `password.hash`), plan §15.A.
// Ostatak koda zove samo ove funkcije, pa nadogradnja biblioteke mijenja jedan modul. Verzija je zakucana (1.7.28);
// tests/auth/auth-internal.test.ts pada ako se bilo koji korišteni dio API-ja promijeni.
type Ctx = Awaited<Auth['$context']>;
export type AuthContext = Ctx;

export type StaffRole = 'owner' | 'admin';

export interface CreateCredentialUserInput {
  email: string;
  name: string;
  /** Samo iz serverskog koda (CLI, prihvatanje pozivnice); nikad iz zahtjeva. */
  role: StaffRole;
  password: string;
}

export interface InternalDeps {
  ctx?: Ctx;
  /** Pozivalac je lozinku već provjerio (HIBP ne ide ponovo unutar transakcije). */
  passwordChecked?: boolean;
  password?: Pick<PasswordOptions, 'fetchImpl' | 'hibpEnabled' | 'timeoutMs'>;
}

export class CreateUserError extends Error {
  constructor(
    readonly code: 'invalid_email' | 'email_taken' | 'password' | 'failed',
    message: string,
  ) {
    super(message);
    this.name = 'CreateUserError';
  }
}

// Drugi argument `createUser` služi samo za `user.validateUserInfo`, koji ne koristimo; tip ga ipak traži.
const NO_VALIDATION_SOURCE = undefined as never;

const context = (deps?: InternalDeps): Promise<Ctx> => (deps?.ctx ? Promise.resolve(deps.ctx) : getAuth().$context);

/**
 * Kreira korisnika i credential nalog ATOMSKI u smislu ishoda: adapter nema transakcioni klijent, pa se pri grešci
 * drugog koraka (`linkAccount`) korisnik briše (kompenzacija). Ako bi i brisanje palo, greška se vraća sa
 * oznakom da je potrebno ručno čišćenje (test: auth-internal.test.ts).
 */
export async function createCredentialUser(input: CreateCredentialUserInput, deps?: InternalDeps) {
  const email = normalizeEmail(input.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new CreateUserError('invalid_email', 'Neispravan email.');
  if (input.role !== 'owner' && input.role !== 'admin') throw new CreateUserError('failed', 'Nepoznata uloga.');
  if (!deps?.passwordChecked) {
    const pw = await validatePassword(input.password, { ...deps?.password, email });
    if (!pw.ok) throw new CreateUserError('password', pw.message);
  }

  const ctx = await context(deps);
  if (await ctx.internalAdapter.findUserByEmail(email)) throw new CreateUserError('email_taken', 'Nalog sa tim emailom već postoji.');

  const hash = await ctx.password.hash(input.password);
  const user = await ctx.internalAdapter.createUser({ email, name: input.name.trim() || email.split('@')[0]!, emailVerified: true, role: input.role }, NO_VALIDATION_SOURCE);
  try {
    await ctx.internalAdapter.linkAccount({ userId: user.id, providerId: 'credential', accountId: user.id, password: hash });
  } catch (cause) {
    try {
      await ctx.internalAdapter.deleteUser(user.id);
    } catch {
      throw new CreateUserError('failed', `Kreiranje naloga nije uspjelo, a korisnik ${user.id} je ostao bez naloga i mora se ručno ukloniti.`);
    }
    throw new CreateUserError('failed', `Kreiranje naloga nije uspjelo: ${cause instanceof Error ? cause.name : 'greška'}. Ništa nije sačuvano.`);
  }
  return user;
}

/** Postavlja novu lozinku credential naloga (hash iz Better Auth-a). Politika lozinke je odgovornost pozivaoca. */
export async function setCredentialPassword(userId: string, password: string, deps?: InternalDeps): Promise<void> {
  const ctx = await context(deps);
  await ctx.internalAdapter.updatePassword(userId, await ctx.password.hash(password));
}

/** Briše sve sesije korisnika (promjena/reset lozinke, deaktivacija). */
export async function revokeUserSessions(userId: string, deps?: InternalDeps): Promise<void> {
  await (await context(deps)).internalAdapter.deleteUserSessions(userId);
}

/** Deaktivacija = `banned` + brisanje svih sesija. Sign-in i `getStaff` odbijaju banned korisnika i bez ovoga. */
export async function deactivateUser(userId: string, actorId: string | null, deps?: InternalDeps): Promise<void> {
  const ctx = await context(deps);
  await ctx.internalAdapter.updateUser(userId, { banned: true });
  await ctx.internalAdapter.deleteUserSessions(userId);
  await audit(getDb(), { action: 'user.deactivated', actorId, entity: 'user', entityId: userId });
}

export async function activateUser(userId: string, actorId: string | null, deps?: InternalDeps): Promise<void> {
  await (await context(deps)).internalAdapter.updateUser(userId, { banned: false });
  await audit(getDb(), { action: 'user.activated', actorId, entity: 'user', entityId: userId });
}

/** Briše jednu sesiju po tokenu (istek po `createdAt`). */
export async function deleteSessionByToken(token: string, deps?: InternalDeps): Promise<void> {
  await (await context(deps)).internalAdapter.deleteSession(token);
}

export type ResetByEmailResult = { ok: true; userId: string } | { ok: false; reason: 'not_found' | 'password'; message: string };

/**
 * Izlaz u nuždi (CLI `create-owner --reset-password`): postavlja novu lozinku, briše SVE sesije tog naloga i piše
 * audit zapis (bez lozinke; `via: cli`). Politika lozinke (uključujući HIBP) važi kao i za reset mejlom.
 */
export async function resetPasswordByEmail(emailInput: string, password: string, deps?: InternalDeps): Promise<ResetByEmailResult> {
  const email = normalizeEmail(emailInput);
  const ctx = await context(deps);
  const found = await ctx.internalAdapter.findUserByEmail(email);
  if (!found) return { ok: false, reason: 'not_found', message: 'Nalog sa tim emailom ne postoji.' };
  const pw = await validatePassword(password, { ...deps?.password, email });
  if (!pw.ok) return { ok: false, reason: 'password', message: pw.message };
  const userId = found.user.id;
  await ctx.internalAdapter.updatePassword(userId, await ctx.password.hash(password));
  await ctx.internalAdapter.deleteUserSessions(userId);
  await audit(getDb(), { action: 'auth.password.reset', actorId: null, entity: 'user', entityId: userId, details: { via: 'cli' } });
  return { ok: true, userId };
}
