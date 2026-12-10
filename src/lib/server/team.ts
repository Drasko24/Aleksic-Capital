import 'server-only';
import { and, asc, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import { audit } from './audit';
import { createAuthForDb } from './auth';
import { CreateUserError, createCredentialUser, setCredentialPassword, type AuthContext, type StaffRole } from './auth-internal';
import { describeMailError, invitationLink, invitationMail, resetLink, resetMail, sendMail } from './mail';
import { validatePassword, type PasswordOptions } from './password-policy';
import { normalizeEmail } from './rate-limit';
import { generateToken, hashToken } from './tokens';

// Tim, pozivnice i reset lozinke (faza 7). Svaka mutacija i njen audit zapis su JEDNA transakcija. Jednokratnost tokena
// garantuje atomičan `UPDATE ... WHERE <nije iskorišćen> AND <nije istekao> RETURNING` (drugi konkurentni zahtjev dobija 0 redova).
// Uloga dolazi isključivo iz argumenata koje postavlja serverski kod (Action, `requireOwner`), nikad iz zahtjeva.
type Db = PostgresJsDatabase<typeof schema>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export const INVITATION_TTL_MS = 48 * 60 * 60 * 1000;
export const RESET_TTL_MS = 30 * 60 * 1000;

export type TeamErrorCode =
  | 'invalid_email'
  | 'invalid_role'
  | 'invalid_name'
  | 'user_exists'
  | 'pending_exists'
  | 'not_found'
  | 'self'
  | 'last_owner'
  | 'already_accepted';

const TEAM_MESSAGES: Record<TeamErrorCode, string> = {
  invalid_email: 'Unesite ispravnu email adresu.',
  invalid_role: 'Nepoznata uloga.',
  invalid_name: 'Unesite prikazano ime (do 80 znakova).',
  user_exists: 'Nalog sa tom email adresom već postoji.',
  pending_exists: 'Pozivnica za tu adresu već postoji. Pošaljite je ponovo iz liste.',
  not_found: 'Stavka nije pronađena.',
  self: 'Ne možete mijenjati sopstveni nalog.',
  last_owner: 'Ne može se deaktivirati ni degradirati posljednji aktivni vlasnik.',
  already_accepted: 'Pozivnica je već iskorišćena.',
};

export class TeamError extends Error {
  constructor(readonly code: TeamErrorCode) {
    super(TEAM_MESSAGES[code]);
    this.name = 'TeamError';
  }
}

const isRole = (r: unknown): r is StaffRole => r === 'owner' || r === 'admin';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const asDb = (tx: Tx) => tx as unknown as Db;

function cleanEmail(raw: unknown): string {
  const email = typeof raw === 'string' ? normalizeEmail(raw) : '';
  if (!EMAIL_RE.test(email) || email.length > 254) throw new TeamError('invalid_email');
  return email;
}

const isUniqueViolation = (e: unknown) => {
  const x = e as { code?: string; cause?: { code?: string } } | null;
  return x?.code === '23505' || x?.cause?.code === '23505';
};

// ---- Pozivnice -------------------------------------------------------------------------------------------------------
export interface IssuedInvitation {
  id: string;
  email: string;
  role: StaffRole;
  /** Sirovi token: samo za mejl; nikad u bazi, auditu ni logu. */
  token: string;
}

export async function createInvitation(db: Db, actorId: string, input: { email: unknown; role: unknown }): Promise<IssuedInvitation> {
  const email = cleanEmail(input.email);
  if (!isRole(input.role)) throw new TeamError('invalid_role');
  const role = input.role;
  const token = generateToken();
  try {
    const id = await db.transaction(async (tx) => {
      const [existing] = await tx.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, email)).limit(1);
      if (existing) throw new TeamError('user_exists');
      const [row] = await tx
        .insert(schema.adminInvitation)
        .values({ email, role, tokenHash: hashToken(token), invitedBy: actorId, expiresAt: new Date(Date.now() + INVITATION_TTL_MS) })
        .returning({ id: schema.adminInvitation.id });
      await audit(tx, { action: 'invitation.created', actorId, entity: 'invitation', entityId: row!.id, details: { role } });
      return row!.id;
    });
    return { id, email, role, token };
  } catch (e) {
    if (isUniqueViolation(e)) throw new TeamError('pending_exists');
    throw e;
  }
}

/** Ponovno slanje: rotira token (stari prestaje važiti), produžava rok i briše `sent_at`. Ne pravi novu pozivnicu ni nalog. */
export async function reissueInvitation(db: Db, actorId: string, invitationId: string): Promise<IssuedInvitation> {
  const token = generateToken();
  return db.transaction(async (tx) => {
    const [inv] = await tx.select().from(schema.adminInvitation).where(eq(schema.adminInvitation.id, invitationId)).for('update');
    if (!inv || inv.revokedAt) throw new TeamError('not_found');
    const [existing] = await tx.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, inv.email)).limit(1);
    if (existing) throw new TeamError('already_accepted'); // nalog postoji: pozivnica je iskorišćena
    // `accepted_at` se vraća na null samo ako nalog NE postoji (zaostala zauzeta pozivnica nakon prekinutog prihvatanja)
    await tx
      .update(schema.adminInvitation)
      .set({ tokenHash: hashToken(token), expiresAt: new Date(Date.now() + INVITATION_TTL_MS), sentAt: null, acceptedAt: null })
      .where(eq(schema.adminInvitation.id, invitationId));
    await audit(tx, { action: 'invitation.resent', actorId, entity: 'invitation', entityId: invitationId });
    return { id: inv.id, email: inv.email, role: inv.role as StaffRole, token };
  });
}

export async function revokeInvitation(db: Db, actorId: string, invitationId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const rows = await tx
      .update(schema.adminInvitation)
      .set({ revokedAt: new Date() })
      .where(and(eq(schema.adminInvitation.id, invitationId), isNull(schema.adminInvitation.acceptedAt), isNull(schema.adminInvitation.revokedAt)))
      .returning({ id: schema.adminInvitation.id });
    if (rows.length === 0) throw new TeamError('not_found');
    await audit(tx, { action: 'invitation.revoked', actorId, entity: 'invitation', entityId: invitationId });
  });
}

export interface MailDeps {
  send?: (to: string, subject: string, text: string) => Promise<void>;
  origin?: string;
}

/**
 * Šalje pozivnicu. Pad slanja NE ruši aplikaciju: u log ide samo sažetak greške (bez adrese i tokena), pozivnica ostaje
 * (sent_at = null) i vlasnik je može ponovo poslati, što rotira token (nema duplikata naloga ni više aktivnih tokena).
 */
export async function deliverInvitation(db: Db, issued: IssuedInvitation, inviterName: string, actorId: string, deps: MailDeps = {}): Promise<boolean> {
  const send = deps.send ?? sendMail;
  try {
    const mail = invitationMail(invitationLink(issued.token, deps.origin), inviterName);
    await send(issued.email, mail.subject, mail.text);
  } catch (e) {
    console.error('Slanje pozivnice nije uspjelo:', describeMailError(e));
    await audit(db, { action: 'invitation.send_failed', actorId, entity: 'invitation', entityId: issued.id }).catch(() => {});
    return false;
  }
  await db.update(schema.adminInvitation).set({ sentAt: new Date() }).where(eq(schema.adminInvitation.id, issued.id));
  return true;
}

export type AcceptResult =
  | { ok: true; userId: string }
  | { ok: false; reason: 'invalid' }
  | { ok: false; reason: 'password'; message: string };

export interface AcceptDeps {
  password?: Pick<PasswordOptions, 'fetchImpl' | 'hibpEnabled' | 'timeoutMs'>;
  /** Zamjena za testove: kontekst Better Auth-a vezan za transakciju. */
  contextFor?: (tx: Db) => Promise<AuthContext>;
}

/**
 * Prihvatanje pozivnice: token + email + ime + lozinka. Sve u JEDNOJ transakciji: iskorišćavanje pozivnice, kreiranje
 * korisnika i credential naloga (adapter Better Auth-a nad istim transakcionim klijentom) i audit. Bilo koja greška
 * poništava sve, pa pozivnica ostaje važeća. Pogrešan token/email/istek/ponovna upotreba daju ISTI ishod (`invalid`).
 */
export async function acceptInvitation(db: Db, input: { token: string; email: string; name: string; password: string }, deps: AcceptDeps = {}): Promise<AcceptResult> {
  const email = normalizeEmail(input.email);
  const tokenHash = hashToken(input.token);
  const valid = and(eq(schema.adminInvitation.tokenHash, tokenHash), eq(schema.adminInvitation.email, email), isNull(schema.adminInvitation.acceptedAt), isNull(schema.adminInvitation.revokedAt), gt(schema.adminInvitation.expiresAt, sql`now()`));

  // Jeftina provjera prije HIBP poziva (da se mrežni poziv ne troši na nevažeću pozivnicu).
  const [peek] = await db.select({ id: schema.adminInvitation.id }).from(schema.adminInvitation).where(valid).limit(1);
  if (!peek) return { ok: false, reason: 'invalid' };
  const pw = await validatePassword(input.password, { ...deps.password, email });
  if (!pw.ok) return { ok: false, reason: 'password', message: pw.message };

  try {
    return await db.transaction(async (tx) => {
      const [claimed] = await tx.update(schema.adminInvitation).set({ acceptedAt: new Date() }).where(valid).returning({ id: schema.adminInvitation.id, role: schema.adminInvitation.role, invitedBy: schema.adminInvitation.invitedBy });
      if (!claimed || !isRole(claimed.role)) throw new InvalidInvitation();
      const ctx = deps.contextFor ? await deps.contextFor(asDb(tx)) : await createAuthForDb(asDb(tx)).$context;
      const user = await createCredentialUser({ email, name: input.name, role: claimed.role, password: input.password }, { ctx, passwordChecked: true });
      await audit(tx, { action: 'user.created', actorId: claimed.invitedBy, entity: 'user', entityId: user.id, details: { role: claimed.role, via: 'invitation' } });
      await audit(tx, { action: 'invitation.accepted', actorId: user.id, entity: 'invitation', entityId: claimed.id });
      return { ok: true as const, userId: user.id };
    });
  } catch (e) {
    if (e instanceof InvalidInvitation) return { ok: false, reason: 'invalid' };
    if (e instanceof CreateUserError && (e.code === 'email_taken' || e.code === 'invalid_email')) return { ok: false, reason: 'invalid' };
    throw e;
  }
}
class InvalidInvitation extends Error {}

// ---- Reset lozinke -----------------------------------------------------------------------------------------------------
/**
 * Zahtjev za reset. Pozivalac uvijek vraća isti odgovor bez obzira da li nalog postoji (ne otkriva email). Neaktivan
 * (deaktiviran) nalog ne dobija link. Prethodni nepotrošeni tokeni tog korisnika se poništavaju.
 */
export async function requestPasswordReset(db: Db, rawEmail: string, deps: MailDeps = {}): Promise<void> {
  const email = normalizeEmail(rawEmail);
  const [u] = await db.select({ id: schema.user.id, banned: schema.user.banned }).from(schema.user).where(eq(schema.user.email, email)).limit(1);
  if (!u || u.banned) return;
  const token = generateToken();
  await db.transaction(async (tx) => {
    await tx.update(schema.passwordReset).set({ usedAt: new Date() }).where(and(eq(schema.passwordReset.userId, u.id), isNull(schema.passwordReset.usedAt)));
    await tx.insert(schema.passwordReset).values({ userId: u.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) });
    await audit(tx, { action: 'auth.password.reset_requested', actorId: u.id, entity: 'user', entityId: u.id });
  });
  const send = deps.send ?? sendMail;
  try {
    const mail = resetMail(resetLink(token, deps.origin));
    await send(email, mail.subject, mail.text);
  } catch (e) {
    console.error('Slanje linka za reset nije uspjelo:', describeMailError(e));
  }
}

export type ResetResult = { ok: true } | { ok: false; reason: 'invalid' } | { ok: false; reason: 'password'; message: string };

/** Reset: token se troši atomično; nova lozinka, brisanje SVIH sesija i audit su jedna transakcija. */
export async function completePasswordReset(db: Db, input: { token: string; newPassword: string }, deps: AcceptDeps = {}): Promise<ResetResult> {
  const tokenHash = hashToken(input.token);
  const live = and(eq(schema.passwordReset.tokenHash, tokenHash), isNull(schema.passwordReset.usedAt), gt(schema.passwordReset.expiresAt, sql`now()`));
  const [peek] = await db
    .select({ userId: schema.passwordReset.userId, email: schema.user.email, banned: schema.user.banned })
    .from(schema.passwordReset)
    .innerJoin(schema.user, eq(schema.user.id, schema.passwordReset.userId))
    .where(live)
    .limit(1);
  if (!peek || peek.banned) return { ok: false, reason: 'invalid' };
  const pw = await validatePassword(input.newPassword, { ...deps.password, email: peek.email });
  if (!pw.ok) return { ok: false, reason: 'password', message: pw.message };

  try {
    await db.transaction(async (tx) => {
      const [claimed] = await tx.update(schema.passwordReset).set({ usedAt: new Date() }).where(live).returning({ userId: schema.passwordReset.userId });
      if (!claimed) throw new InvalidInvitation();
      const ctx = deps.contextFor ? await deps.contextFor(asDb(tx)) : await createAuthForDb(asDb(tx)).$context;
      await setCredentialPassword(claimed.userId, input.newPassword, { ctx });
      await tx.delete(schema.session).where(eq(schema.session.userId, claimed.userId));
      await tx.update(schema.passwordReset).set({ usedAt: new Date() }).where(and(eq(schema.passwordReset.userId, claimed.userId), isNull(schema.passwordReset.usedAt)));
      await audit(tx, { action: 'auth.password.reset', actorId: claimed.userId, entity: 'user', entityId: claimed.userId });
    });
    return { ok: true };
  } catch (e) {
    if (e instanceof InvalidInvitation) return { ok: false, reason: 'invalid' };
    throw e;
  }
}

// ---- Nalozi ------------------------------------------------------------------------------------------------------------
/**
 * Zaključava SVE aktivne owner-e (redom po id-u, pa nema deadlock-a) i vraća njihove id-eve. Dvije konkurentne
 * deaktivacije/degradacije se tako serijalizuju i druga vidi stanje poslije prve.
 */
async function lockActiveOwners(tx: Tx): Promise<string[]> {
  const rows = await tx
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(and(eq(schema.user.role, 'owner'), eq(schema.user.banned, false)))
    .orderBy(asc(schema.user.id))
    .for('update');
  return rows.map((r) => r.id);
}

async function loadTarget(tx: Tx, userId: string) {
  const [t] = await tx.select({ id: schema.user.id, role: schema.user.role, banned: schema.user.banned }).from(schema.user).where(eq(schema.user.id, userId)).for('update');
  if (!t) throw new TeamError('not_found');
  return t;
}

export async function deactivateMember(db: Db, actorId: string, userId: string): Promise<void> {
  if (actorId === userId) throw new TeamError('self');
  await db.transaction(async (tx) => {
    const owners = await lockActiveOwners(tx);
    const target = await loadTarget(tx, userId);
    if (target.banned) return;
    if (target.role === 'owner' && owners.length <= 1) throw new TeamError('last_owner');
    await tx.update(schema.user).set({ banned: true, updatedAt: new Date() }).where(eq(schema.user.id, userId));
    await tx.delete(schema.session).where(eq(schema.session.userId, userId));
    await audit(tx, { action: 'user.deactivated', actorId, entity: 'user', entityId: userId });
  });
}

/**
 * Trajno briše nalog (red u `user`; sesije, veze naloga i tokeni reseta nestaju kaskadno, `invited_by` postaje null).
 * Audit zapis ostaje (bez FK) i nosi email obrisanog naloga. Isti zaštitni uslovi kao deaktivacija: ne sopstveni nalog,
 * ne posljednji aktivni owner. Nepovratno.
 */
export async function deleteMember(db: Db, actorId: string, userId: string): Promise<void> {
  if (actorId === userId) throw new TeamError('self');
  await db.transaction(async (tx) => {
    const owners = await lockActiveOwners(tx);
    const target = await loadTarget(tx, userId);
    if (target.role === 'owner' && !target.banned && owners.length <= 1) throw new TeamError('last_owner');
    const [row] = await tx.select({ email: schema.user.email }).from(schema.user).where(eq(schema.user.id, userId));
    await tx.delete(schema.user).where(eq(schema.user.id, userId));
    await audit(tx, { action: 'user.deleted', actorId, entity: 'user', entityId: userId, details: { email: row?.email ?? null, role: target.role } });
  });
}

export async function activateMember(db: Db, actorId: string, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await lockActiveOwners(tx);
    const target = await loadTarget(tx, userId);
    if (!target.banned) return;
    await tx.update(schema.user).set({ banned: false, updatedAt: new Date() }).where(eq(schema.user.id, userId));
    await audit(tx, { action: 'user.activated', actorId, entity: 'user', entityId: userId });
  });
}

export async function changeMemberRole(db: Db, actorId: string, userId: string, role: unknown): Promise<void> {
  if (!isRole(role)) throw new TeamError('invalid_role');
  if (actorId === userId) throw new TeamError('self');
  await db.transaction(async (tx) => {
    const owners = await lockActiveOwners(tx);
    const target = await loadTarget(tx, userId);
    if (target.role === role) return;
    if (target.role === 'owner' && role === 'admin' && !target.banned && owners.length <= 1) throw new TeamError('last_owner');
    await tx.update(schema.user).set({ role, updatedAt: new Date() }).where(eq(schema.user.id, userId));
    await audit(tx, { action: 'user.role_changed', actorId, entity: 'user', entityId: userId, details: { from: target.role, to: role } });
  });
}

/** Prikazano ime (npr. „Ivan Aleksić (kum)“) razlikuje istoimene članove u Timu, audit-u i mejlovima pozivnica. */
export const MAX_DISPLAY_NAME = 80;
export async function renameMember(db: Db, actorId: string, userId: string, rawName: unknown): Promise<void> {
  const name = typeof rawName === 'string' ? rawName.replace(/\s+/g, ' ').trim() : '';
  if (!name || name.length > MAX_DISPLAY_NAME || /[\u0000-\u001f\u007f]/.test(name)) throw new TeamError('invalid_name');
  await db.transaction(async (tx) => {
    const target = await loadTarget(tx, userId);
    await tx.update(schema.user).set({ name, updatedAt: new Date() }).where(eq(schema.user.id, target.id));
    await audit(tx, { action: 'user.renamed', actorId, entity: 'user', entityId: userId });
  });
}

// ---- Čitanje (samo owner stranice) -------------------------------------------------------------------------------------
export async function listMembers(db: Db) {
  return db
    .select({ id: schema.user.id, name: schema.user.name, email: schema.user.email, role: schema.user.role, banned: schema.user.banned, createdAt: schema.user.createdAt })
    .from(schema.user)
    .orderBy(asc(schema.user.createdAt));
}

/** Aktivne (neiskorišćene, nepovučene) pozivnice. */
export async function listPendingInvitations(db: Db) {
  return db
    .select({ id: schema.adminInvitation.id, email: schema.adminInvitation.email, role: schema.adminInvitation.role, createdAt: schema.adminInvitation.createdAt, expiresAt: schema.adminInvitation.expiresAt, sentAt: schema.adminInvitation.sentAt })
    .from(schema.adminInvitation)
    .where(and(isNull(schema.adminInvitation.acceptedAt), isNull(schema.adminInvitation.revokedAt)))
    .orderBy(desc(schema.adminInvitation.createdAt));
}

export const AUDIT_PAGE_SIZES = [50, 100, 200] as const;

/** Zadnjih N audit događaja: bez emailova i tokena (audit ih ni ne čuva; ime aktera je jedino što se spaja). */
export async function listRecentAudit(db: Db, limit: number = 100) {
  const n = Math.min(Math.max(Math.trunc(limit) || 100, 1), 200);
  return db
    .select({
      id: schema.auditLog.id,
      at: schema.auditLog.at,
      action: schema.auditLog.action,
      entity: schema.auditLog.entity,
      entityId: schema.auditLog.entityId,
      details: schema.auditLog.details,
      actorName: schema.user.name,
    })
    .from(schema.auditLog)
    .leftJoin(schema.user, eq(schema.user.id, schema.auditLog.actorId))
    .orderBy(desc(schema.auditLog.id))
    .limit(n);
}

