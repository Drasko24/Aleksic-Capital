// Faza 7: pozivnice (jednokratnost, istek, email, konkurencija, atomičnost), deaktivacija/degradacija, zaštita zadnjeg
// owner-a (i konkurentno), konzistentnost mutacije i audita. Servisni sloj nad pravom bazom; HTTP i mejl su u drugim fajlovima.
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_SECRET } from '../helpers/next-server';
import { cleanTestData, connect, emailOf, makeAuth, makeUser, signIn, STRONG, DOMAIN } from '../helpers/auth-env';
import { testUrls } from '../db/guard';

const env = connect();
process.env.DATABASE_URL = testUrls().app;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
process.env.BETTER_AUTH_URL = 'http://localhost:3999';
process.env.HIBP_ENABLED = 'false';

const team = await import('@/lib/server/team');
const h = makeAuth(env);
const PW = { hibpEnabled: false } as const;
const ORIGIN = 'http://localhost:3999';

const cleanInvites = () => env.owner`DELETE FROM admin_invitation WHERE email LIKE ${'%@' + DOMAIN}`;
beforeAll(async () => {
  await cleanInvites();
  await cleanTestData(env);
});
afterAll(async () => {
  await cleanInvites();
  await cleanTestData(env);
  await env.owner`DROP TRIGGER IF EXISTS p7_fail_audit ON audit_log`.catch(() => {});
  await env.owner`DROP FUNCTION IF EXISTS p7_fail_audit()`.catch(() => {});
  await env.app.end();
  await env.owner.end();
});

const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const users = (email: string) => env.owner`SELECT id, role, banned FROM "user" WHERE email = ${email}`;
const invRows = (email: string) => env.owner`SELECT * FROM admin_invitation WHERE email = ${email} ORDER BY created_at`;
const accept = (token: string, email: string, extra: Partial<Parameters<typeof team.acceptInvitation>[1]> = {}, deps: Parameters<typeof team.acceptInvitation>[2] = { password: PW }) =>
  team.acceptInvitation(env.db, { token, email, name: 'Novi Član', password: STRONG, ...extra }, deps);
let owner: Awaited<ReturnType<typeof makeUser>>;
beforeAll(async () => {
  owner = await makeUser(h.auth, 't7-owner', 'owner');
});

describe('pozivnica: izdavanje', () => {
  it('token ima 256 bita (43 znaka base64url), u bazi je samo SHA-256, rok 48 h, uloga zadata serverski', async () => {
    const email = emailOf('inv-a');
    const inv = await team.createInvitation(env.db, owner.id, { email: email.toUpperCase(), role: 'admin' });
    expect(inv.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(inv.token, 'base64url')).toHaveLength(32);
    const [row] = await invRows(email);
    expect(row!.token_hash).toBe(sha(inv.token));
    expect(JSON.stringify(row)).not.toContain(inv.token);
    expect(row!.role).toBe('admin');
    const ttl = new Date(row!.expires_at).getTime() - new Date(row!.created_at).getTime();
    expect(Math.abs(ttl - 48 * 3600_000)).toBeLessThan(5000);
    const audits = JSON.stringify(await env.owner`SELECT * FROM audit_log WHERE entity = 'invitation' AND entity_id = ${inv.id}`);
    expect(audits).toContain('invitation.created');
    expect(audits).not.toContain(inv.token);
    expect(audits).not.toContain(email);
  });

  it('nevažeći email/uloga, postojeći nalog i druga aktivna pozivnica za istu adresu se odbijaju', async () => {
    await expect(team.createInvitation(env.db, owner.id, { email: 'nije-email', role: 'admin' })).rejects.toMatchObject({ code: 'invalid_email' });
    await expect(team.createInvitation(env.db, owner.id, { email: emailOf('inv-b'), role: 'superadmin' })).rejects.toMatchObject({ code: 'invalid_role' });
    await expect(team.createInvitation(env.db, owner.id, { email: emailOf('inv-b'), role: undefined })).rejects.toMatchObject({ code: 'invalid_role' });
    await expect(team.createInvitation(env.db, owner.id, { email: emailOf('t7-owner'), role: 'admin' })).rejects.toMatchObject({ code: 'user_exists' });
    await team.createInvitation(env.db, owner.id, { email: emailOf('inv-b'), role: 'admin' });
    await expect(team.createInvitation(env.db, owner.id, { email: emailOf('inv-b'), role: 'admin' })).rejects.toMatchObject({ code: 'pending_exists' });
    expect(await invRows(emailOf('inv-b'))).toHaveLength(1);
  });

  it('ponovno slanje poništava prethodni token: stari ne radi, novi radi, i dalje je jedna aktivna pozivnica', async () => {
    const email = emailOf('inv-c');
    const first = await team.createInvitation(env.db, owner.id, { email, role: 'admin' });
    const second = await team.reissueInvitation(env.db, owner.id, first.id);
    expect(second.id).toBe(first.id);
    expect(second.token).not.toBe(first.token);
    expect(await invRows(email)).toHaveLength(1);
    expect(await accept(first.token, email)).toEqual({ ok: false, reason: 'invalid' });
    expect(await accept(second.token, email)).toMatchObject({ ok: true });
    expect(await users(email)).toHaveLength(1);
    await expect(team.reissueInvitation(env.db, owner.id, first.id)).rejects.toMatchObject({ code: 'already_accepted' });
  });
});

describe('pozivnica: prihvatanje', () => {
  it('uspjeh: uloga iz pozivnice (ne iz ulaza), credential nalog, prijava radi, audit u istoj transakciji bez tajni', async () => {
    const email = emailOf('inv-ok');
    const inv = await team.createInvitation(env.db, owner.id, { email, role: 'admin' });
    // pokušaj nametanja uloge kroz dodatna polja ulaza
    const r = await accept(inv.token, email, { role: 'owner' } as never);
    expect(r).toMatchObject({ ok: true });
    const [u] = await users(email);
    expect(u!.role).toBe('admin');
    expect((await env.owner`SELECT provider_id FROM account WHERE user_id = ${u!.id}`).map((a) => a.provider_id)).toEqual(['credential']);
    expect((await signIn(h, email, STRONG)).res.status).toBe(200);
    const [row] = await invRows(email);
    expect(row!.accepted_at).not.toBeNull();
    const audits = await env.owner`SELECT action, actor_id, details FROM audit_log WHERE entity_id IN (${u!.id}, ${inv.id}) ORDER BY id`;
    expect(audits.map((a) => a.action)).toEqual(expect.arrayContaining(['user.created', 'invitation.accepted']));
    expect(JSON.stringify(audits)).not.toContain(inv.token);
    expect(JSON.stringify(audits)).not.toContain(STRONG);
    expect(JSON.stringify(audits)).not.toContain(email);
  });

  it('ponovna upotreba: drugi pokušaj sa istim tokenom je odbijen, bez drugog naloga', async () => {
    const email = emailOf('inv-reuse');
    const inv = await team.createInvitation(env.db, owner.id, { email, role: 'admin' });
    expect(await accept(inv.token, email)).toMatchObject({ ok: true });
    expect(await accept(inv.token, email, { password: 'Druga-Obala-9921-luka' })).toEqual({ ok: false, reason: 'invalid' });
    expect(await users(email)).toHaveLength(1);
  });

  it('istekla: odbijena (isti ishod kao nevažeća), nalog se ne pravi', async () => {
    const email = emailOf('inv-exp');
    const inv = await team.createInvitation(env.db, owner.id, { email, role: 'admin' });
    await env.owner`UPDATE admin_invitation SET expires_at = now() - interval '1 second' WHERE id = ${inv.id}`;
    expect(await accept(inv.token, email)).toEqual({ ok: false, reason: 'invalid' });
    expect(await users(email)).toHaveLength(0);
    // 47 h 59 min još važi
    await env.owner`UPDATE admin_invitation SET expires_at = now() + interval '1 minute' WHERE id = ${inv.id}`;
    expect(await accept(inv.token, email)).toMatchObject({ ok: true });
  });

  it('pogrešan email: odbijena istim ishodom i NE troši token; ispravan email poslije prolazi', async () => {
    const email = emailOf('inv-mail');
    const inv = await team.createInvitation(env.db, owner.id, { email, role: 'admin' });
    expect(await accept(inv.token, emailOf('neko-drugi'))).toEqual({ ok: false, reason: 'invalid' });
    expect(await users(emailOf('neko-drugi'))).toHaveLength(0);
    expect((await invRows(email))[0]!.accepted_at).toBeNull();
    expect(await accept(inv.token, email.toUpperCase())).toMatchObject({ ok: true });
  });

  it('nepoznat i povučen token: isti ishod', async () => {
    const email = emailOf('inv-rev');
    const inv = await team.createInvitation(env.db, owner.id, { email, role: 'admin' });
    await team.revokeInvitation(env.db, owner.id, inv.id);
    expect(await accept(inv.token, email)).toEqual({ ok: false, reason: 'invalid' });
    expect(await accept('A'.repeat(43), email)).toEqual({ ok: false, reason: 'invalid' });
    await expect(team.revokeInvitation(env.db, owner.id, inv.id)).rejects.toMatchObject({ code: 'not_found' });
    // povučena pozivnica oslobađa adresu za novu
    await expect(team.createInvitation(env.db, owner.id, { email, role: 'admin' })).resolves.toBeTruthy();
  });

  it('konkurentno prihvatanje: 8 paralelnih zahtjeva, tačno jedan uspijeva, jedan nalog', async () => {
    const email = emailOf('inv-race');
    const inv = await team.createInvitation(env.db, owner.id, { email, role: 'admin' });
    const results = await Promise.all(Array.from({ length: 8 }, () => accept(inv.token, email)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.reason === 'invalid')).toHaveLength(7);
    expect(await users(email)).toHaveLength(1);
    expect(await env.owner`SELECT 1 FROM account WHERE user_id = ${(await users(email))[0]!.id}`).toHaveLength(1);
  });

  it('atomičnost: pad drugog koraka (nalog) poništava i iskorišćavanje pozivnice i korisnika; pozivnica ostaje važeća', async () => {
    const email = emailOf('inv-atom');
    const inv = await team.createInvitation(env.db, owner.id, { email, role: 'admin' });
    const broken = {
      password: PW,
      contextFor: async (tx: unknown) => {
        const ctx = await (await import('@/lib/server/auth')).createAuthForDb(tx as never).$context;
        ctx.internalAdapter.linkAccount = (async () => {
          throw new Error('prekid drugog koraka');
        }) as typeof ctx.internalAdapter.linkAccount;
        return ctx;
      },
    };
    await expect(accept(inv.token, email, {}, broken)).rejects.toThrow();
    expect(await users(email)).toHaveLength(0);
    expect((await invRows(email))[0]!.accepted_at).toBeNull();
    expect(await env.owner`SELECT 1 FROM audit_log WHERE entity = 'invitation' AND entity_id = ${inv.id} AND action = 'invitation.accepted'`).toHaveLength(0);
    expect(await accept(inv.token, email)).toMatchObject({ ok: true }); // može se ponoviti
  });

  it('lozinka: kompromitovana se odbija porukom, pozivnica ostaje neiskorišćena; HIBP pad zatvara unos', async () => {
    const email = emailOf('inv-pw');
    const inv = await team.createInvitation(env.db, owner.id, { email, role: 'admin' });
    const sha1 = createHash('sha1').update(STRONG).digest('hex').toUpperCase();
    const pwned = vi.fn(async () => new Response(`${sha1.slice(5)}:12\r\n`));
    const down = vi.fn(async () => Promise.reject(new Error('mreža')));
    const r1 = await accept(inv.token, email, {}, { password: { hibpEnabled: true, fetchImpl: pwned as never } });
    expect(r1).toMatchObject({ ok: false, reason: 'password' });
    const r2 = await accept(inv.token, email, {}, { password: { hibpEnabled: true, fetchImpl: down as never } });
    expect(r2).toMatchObject({ ok: false, reason: 'password' });
    expect(await accept(inv.token, email, { password: 'kratka' })).toMatchObject({ ok: false, reason: 'password' });
    expect(await users(email)).toHaveLength(0);
    expect((await invRows(email))[0]!.accepted_at).toBeNull();
    expect(await accept(inv.token, email)).toMatchObject({ ok: true });
  });
});

describe('pozivnica: neuspjelo slanje mejla', () => {
  it('pad SMTP-a: aplikacija ne pada, log bez adrese i tokena, sent_at ostaje null; ponovno slanje rotira token bez duplikata', async () => {
    const email = emailOf('inv-smtp');
    const inv = await team.createInvitation(env.db, owner.id, { email, role: 'admin' });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = async () => {
      throw Object.assign(new Error(`Recipient rejected: ${email} ${inv.token}`), { code: 'EENVELOPE', responseCode: 550 });
    };
    expect(await team.deliverInvitation(env.db, inv, 'Vlasnik', owner.id, { send: failing, origin: ORIGIN })).toBe(false);
    const logged = JSON.stringify(spy.mock.calls);
    spy.mockRestore();
    expect(logged).toContain('EENVELOPE');
    expect(logged).not.toContain(email);
    expect(logged).not.toContain(inv.token);
    expect(logged).not.toContain(DOMAIN);
    expect((await invRows(email))[0]!.sent_at).toBeNull();
    expect(await env.owner`SELECT 1 FROM audit_log WHERE action = 'invitation.send_failed' AND entity_id = ${inv.id}`).toHaveLength(1);

    const again = await team.reissueInvitation(env.db, owner.id, inv.id);
    const sent: string[] = [];
    expect(await team.deliverInvitation(env.db, again, 'Vlasnik', owner.id, { send: async (_to, _s, text) => void sent.push(text), origin: ORIGIN })).toBe(true);
    expect(sent[0]).toContain(`${ORIGIN}/pozivnica#t=${again.token}`);
    expect((await invRows(email))[0]!.sent_at).not.toBeNull();
    expect(await invRows(email)).toHaveLength(1);
    expect(await accept(inv.token, email)).toEqual({ ok: false, reason: 'invalid' }); // token iz propalog slanja ne važi
    expect(await accept(again.token, email)).toMatchObject({ ok: true });
    expect(await users(email)).toHaveLength(1);
  });
});

describe('nalozi: deaktivacija, uloge, zadnji owner', () => {
  it('deaktivacija: banned + sve sesije obrisane + audit u istoj transakciji; prijava odbijena; aktivacija vraća pristup', async () => {
    const admin = await makeUser(h.auth, 't7-deact', 'admin');
    const s1 = await signIn(h, emailOf('t7-deact'), STRONG);
    const s2 = await signIn(h, emailOf('t7-deact'), STRONG);
    expect(await h.auth.api.getSession({ headers: s1.headers })).toBeTruthy();
    await team.deactivateMember(env.db, owner.id, admin.id);
    expect(await h.auth.api.getSession({ headers: s1.headers })).toBeNull();
    expect(await h.auth.api.getSession({ headers: s2.headers })).toBeNull();
    expect(await env.owner`SELECT 1 FROM session WHERE user_id = ${admin.id}`).toHaveLength(0);
    expect((await users(emailOf('t7-deact')))[0]!.banned).toBe(true);
    expect((await signIn(h, emailOf('t7-deact'), STRONG)).res.status).toBeGreaterThanOrEqual(400);
    expect(await env.owner`SELECT 1 FROM audit_log WHERE action = 'user.deactivated' AND entity_id = ${admin.id}`).toHaveLength(1);
    await team.activateMember(env.db, owner.id, admin.id);
    expect((await signIn(h, emailOf('t7-deact'), STRONG)).res.status).toBe(200);
  });

  it('brisanje naloga: red nestaje, sesije nestaju, audit ostaje; sopstveni nalog se ne briše', async () => {
    const u = await makeUser(h.auth, 't7-del', 'admin');
    await signIn(h, emailOf('t7-del'), STRONG);
    await team.deleteMember(env.db, owner.id, u.id);
    expect(await users(emailOf('t7-del'))).toHaveLength(0);
    expect(await env.owner`SELECT 1 FROM session WHERE user_id = ${u.id}`).toHaveLength(0);
    expect(await env.owner`SELECT 1 FROM audit_log WHERE action = 'user.deleted' AND entity_id = ${u.id}`).toHaveLength(1);
    await expect(team.deleteMember(env.db, owner.id, u.id)).rejects.toMatchObject({ code: 'not_found' });
    await expect(team.deleteMember(env.db, owner.id, owner.id)).rejects.toMatchObject({ code: 'self' });
  });

  it('sopstveni nalog se ne mijenja (deaktivacija, uloga)', async () => {
    await expect(team.deactivateMember(env.db, owner.id, owner.id)).rejects.toMatchObject({ code: 'self' });
    await expect(team.changeMemberRole(env.db, owner.id, owner.id, 'admin')).rejects.toMatchObject({ code: 'self' });
  });

  it('promjena uloge: admin→owner→admin uz audit; nepoznata uloga odbijena', async () => {
    const u = await makeUser(h.auth, 't7-role', 'admin');
    await expect(team.changeMemberRole(env.db, owner.id, u.id, 'root')).rejects.toMatchObject({ code: 'invalid_role' });
    await team.changeMemberRole(env.db, owner.id, u.id, 'owner');
    expect((await users(emailOf('t7-role')))[0]!.role).toBe('owner');
    await team.changeMemberRole(env.db, owner.id, u.id, 'admin');
    expect((await users(emailOf('t7-role')))[0]!.role).toBe('admin');
    expect(await env.owner`SELECT 1 FROM audit_log WHERE action = 'user.role_changed' AND entity_id = ${u.id}`).toHaveLength(2);
  });

  // Za ove testove mora postojati TAČNO jedan aktivan owner među test nalozima; ostali owner-i iz drugih baza/testova se ne dotiču:
  // zaključavanje je nad cijelom tabelom, pa test privremeno deaktivira sve ostale owner-e u test domenu i vraća ih.
  it('zadnji aktivni owner se ne može deaktivirati ni degradirati', async () => {
    const all = await env.owner`SELECT id FROM "user" WHERE role = 'owner' AND banned = false AND id <> ${owner.id}`;
    const others = all.map((r) => r.id as string);
    if (others.length) await env.owner`UPDATE "user" SET banned = true WHERE id IN ${env.owner(others)}`;
    try {
      const helper = await makeUser(h.auth, 't7-helper', 'admin');
      await expect(team.deactivateMember(env.db, helper.id, owner.id)).rejects.toMatchObject({ code: 'last_owner' });
      await expect(team.changeMemberRole(env.db, helper.id, owner.id, 'admin')).rejects.toMatchObject({ code: 'last_owner' });
      expect((await users(emailOf('t7-owner')))[0]).toMatchObject({ role: 'owner', banned: false });
    } finally {
      if (others.length) await env.owner`UPDATE "user" SET banned = false WHERE id IN ${env.owner(others)}`;
    }
  });

  it('konkurentno: dva owner-a se međusobno deaktiviraju/degradiraju istovremeno, uvijek ostaje bar jedan aktivan owner', async () => {
    const others = (await env.owner`SELECT id FROM "user" WHERE role = 'owner' AND banned = false AND email NOT LIKE ${'%@' + DOMAIN}`).map((r) => r.id as string);
    if (others.length) await env.owner`UPDATE "user" SET banned = true WHERE id IN ${env.owner(others)}`;
    try {
      for (let round = 0; round < 6; round++) {
        const a = await makeUser(h.auth, `t7-ra${round}`, 'owner');
        const b = await makeUser(h.auth, `t7-rb${round}`, 'owner');
        await env.owner`UPDATE "user" SET banned = true WHERE id = ${owner.id}`; // samo a i b su aktivni owner-i
        const ops = round % 2 === 0
          ? [team.deactivateMember(env.db, a.id, b.id), team.deactivateMember(env.db, b.id, a.id)]
          : [team.changeMemberRole(env.db, a.id, b.id, 'admin'), team.changeMemberRole(env.db, b.id, a.id, 'admin')];
        const settled = await Promise.allSettled(ops);
        const active = await env.owner`SELECT id FROM "user" WHERE role = 'owner' AND banned = false AND id IN (${a.id}, ${b.id})`;
        expect(active.length, `runda ${round}`).toBeGreaterThanOrEqual(1);
        expect(settled.filter((s) => s.status === 'fulfilled').length, `runda ${round}`).toBe(1);
        const failed = settled.find((s) => s.status === 'rejected') as PromiseRejectedResult;
        expect(failed.reason).toMatchObject({ code: 'last_owner' });
        await env.owner`UPDATE "user" SET banned = false WHERE id = ${owner.id}`;
        await env.owner`UPDATE "user" SET banned = true WHERE id IN (${a.id}, ${b.id})`; // ukloni iz igre za sljedeću rundu
      }
    } finally {
      await env.owner`UPDATE "user" SET banned = false, role = 'owner' WHERE id = ${owner.id}`;
      if (others.length) await env.owner`UPDATE "user" SET banned = false WHERE id IN ${env.owner(others)}`;
    }
  }, 60_000);

  it('mutacija i audit su jedna transakcija: pad audita poništava deaktivaciju (korisnik aktivan, sesije netaknute)', async () => {
    const u = await makeUser(h.auth, 't7-tx', 'admin');
    const s = await signIn(h, emailOf('t7-tx'), STRONG);
    await env.owner`CREATE OR REPLACE FUNCTION p7_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action = 'user.deactivated' OR NEW.action = 'user.role_changed' THEN RAISE EXCEPTION 'audit pao (test)'; END IF; RETURN NEW; END $$`;
    await env.owner`CREATE TRIGGER p7_fail_audit BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION p7_fail_audit()`;
    try {
      await expect(team.deactivateMember(env.db, owner.id, u.id)).rejects.toThrow();
      await expect(team.changeMemberRole(env.db, owner.id, u.id, 'owner')).rejects.toThrow();
    } finally {
      await env.owner`DROP TRIGGER p7_fail_audit ON audit_log`;
      await env.owner`DROP FUNCTION p7_fail_audit()`;
    }
    expect((await users(emailOf('t7-tx')))[0]).toMatchObject({ banned: false, role: 'admin' });
    expect(await h.auth.api.getSession({ headers: s.headers })).toBeTruthy();
  });
});

