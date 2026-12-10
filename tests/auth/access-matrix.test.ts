// Faza 4: matrica autorizacije nivo × (stranice, Route Handleri, Server Actions).
// 1) Otkrivanje: svaka ruta/akcija iz koda mora imati nivo u src/lib/access.ts (i obrnuto): nova ruta bez nivoa obara test.
// 2) Ponašanje: za svaki nivo se operacija STVARNO izvršava kao gost, falsifikovan kolačić, deaktiviran, istekao,
//    admin i owner na pokrenutom `next start` (stranice i handleri) i u procesu (akcije). Deklaracija se ne uzima na vjeru.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ACTION_ACCESS, ROUTE_ACCESS, type AccessLevel } from '@/lib/access';
import { discoverActions, discoverRoutes } from '../helpers/discovery';
import { startServer, TEST_SECRET, type TestServer } from '../helpers/next-server';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../helpers/auth-env';
import { testUrls } from '../db/guard';

// ---- Otkrivanje --------------------------------------------------------------------------------------------------
describe('otkrivanje: svaka ruta i akcija ima deklarisan nivo', () => {
  const routes = discoverRoutes();
  it('svaka ruta iz src/app je u ROUTE_ACCESS (nova ruta bez nivoa obara test)', () => {
    const missing = routes.map((r) => r.pattern).filter((p) => !(p in ROUTE_ACCESS));
    expect(missing, `Rute bez nivoa pristupa u src/lib/access.ts: ${missing.join(', ')}`).toEqual([]);
  });
  it('nijedan unos u ROUTE_ACCESS nema fajl (nema zastarjelih deklaracija)', () => {
    const found = new Set(routes.map((r) => r.pattern));
    const stale = Object.keys(ROUTE_ACCESS).filter((p) => !found.has(p));
    expect(stale).toEqual([]);
  });
  it('svaka Server Action je u ACTION_ACCESS i obrnuto', () => {
    const found = discoverActions().map((a) => a.key);
    expect(found.filter((k) => !(k in ACTION_ACCESS)), 'Akcije bez nivoa').toEqual([]);
    expect(Object.keys(ACTION_ACCESS).filter((k) => !found.includes(k))).toEqual([]);
  });
  it('otkrivanje stvarno hvata novu rutu i novu akciju (negativna provjera samog testa)', () => {
    const synthetic = [...routes.map((r) => r.pattern), '/admin/nova-ruta'];
    expect(synthetic.filter((p) => !(p in ROUTE_ACCESS))).toEqual(['/admin/nova-ruta']);
  });
  it('zaštićene rute su u kodu zaista omotane (statička provjera uz dinamičku ispod)', async () => {
    const { readFileSync } = await import('node:fs');
    for (const r of routes) {
      const level = ROUTE_ACCESS[r.pattern];
      const src = readFileSync(r.file, 'utf8');
      if (r.kind === 'handler' && level === 'admin') expect(src, r.file).toMatch(/adminRoute\(/);
      if (r.kind === 'handler' && level === 'owner') expect(src, r.file).toMatch(/ownerRoute\(/);
      if (r.kind === 'page' && level === 'admin') expect(src, r.file).toMatch(/requireAdmin\(\)/);
      if (r.kind === 'page' && level === 'owner') expect(src, r.file).toMatch(/requireOwner\(\)|requireAuditViewer\(\)/); // audit je stroži od owner nivoa (jedan vlasnik)
    }
  });
});

// ---- Ponašanje: HTTP ---------------------------------------------------------------------------------------------
const env = connect(); // guard prije promjene env-a
process.env.DATABASE_URL = testUrls().app;
process.env.BETTER_AUTH_SECRET = TEST_SECRET;
process.env.HIBP_ENABLED = 'false';
const PORT = 3321;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.BETTER_AUTH_URL = BASE;

type Actor = 'guest' | 'forged' | 'banned' | 'expired' | 'admin' | 'owner';
const ACTORS: Actor[] = ['guest', 'forged', 'banned', 'expired', 'admin', 'owner'];
const cookies: Partial<Record<Actor, string>> = {};
let server: TestServer;
const h = makeAuth(env, {}, BASE);

async function login(name: string): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() },
    body: JSON.stringify({ email: emailOf(name), password: STRONG }),
  });
  expect(res.status, `prijava ${name}`).toBe(200);
  return res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}

beforeAll(async () => {
  await cleanTestData(env);
  for (const [n, role] of [['mx-admin', 'admin'], ['mx-owner', 'owner'], ['mx-banned', 'admin'], ['mx-expired', 'admin']] as const) await makeUser(h.auth, n, role);
  // Oglas za dinamičke admin stranice (/admin/nekretnine/[id]); nacrt, bez fotografija.
  await env.owner`DELETE FROM property WHERE id = 'mx-prop-1'`;
  await env.owner`INSERT INTO property (id, slug, publication, transaction, kind, structure, title, summary, city, area)
                  VALUES ('mx-prop-1', 'mx-prop-1', 'draft', 'sale', 'apartment', 'studio', 'Matrica probni nacrt', 'Probni sažetak oglasa', 'tivat', 30)`;
  server = await startServer(PORT, { TRUSTED_PROXIES: '127.0.0.1', AUDIT_VIEWER_EMAIL: emailOf('mx-owner') });
  cookies.admin = await login('mx-admin');
  cookies.owner = await login('mx-owner');
  cookies.banned = await login('mx-banned');
  cookies.expired = await login('mx-expired');
  cookies.forged = 'ac.session_token=falsifikovano.vrijednost';
  await env.owner`UPDATE "user" SET banned = true WHERE email = ${emailOf('mx-banned')}`; // sesija preživi, korisnik je deaktiviran
  await env.owner`UPDATE session SET created_at = now() - interval '25 hours', expires_at = now() + interval '5 hours' WHERE user_id = (SELECT id FROM "user" WHERE email = ${emailOf('mx-expired')})`;
}, 180_000);
afterAll(async () => {
  await server?.stop();
  await cleanTestData(env);
  await env.owner`DELETE FROM property WHERE id = 'mx-prop-1'`;
  await env.owner`DELETE FROM audit_log WHERE entity = 'property' AND entity_id = 'mx-prop-1'`;
  await env.app.end();
  await env.owner.end();
});

const PARAMS: Record<string, string> = { '[id]': 'mx-prop-1', '[slug]': 'ne-postoji-x', '[...path]': 'properties/x/y-480.webp', '[...all]': 'ok' };
const fill = (pattern: string) => pattern.replace(/\[\.\.\.\w+\]|\[\w+\]/g, (m) => (pattern.includes('/tim/') && m === '[slug]' ? 'ivan-aleksic-1' : PARAMS[m]!));
const call = (method: string, url: string, actor: Actor, extra: Record<string, string> = {}) =>
  fetch(BASE + url, { method, redirect: 'manual', headers: { ...(cookies[actor] ? { cookie: cookies[actor]! } : {}), origin: BASE, ...extra } });

describe('ponašanje: javne rute (isti ishod za sve aktere, bez prijave)', () => {
  const routes = discoverRoutes().filter((r) => ROUTE_ACCESS[r.pattern] === 'public' && r.pattern !== '/adminSs');
  for (const r of routes) {
    it(`${r.pattern}`, async () => {
      const statuses = new Set<number>();
      for (const actor of ACTORS) {
        const res = await call(r.methods.includes('GET') ? 'GET' : r.methods[0]!, fill(r.pattern), actor);
        expect([401, 403, 307, 308], `${actor} ${r.pattern}`).not.toContain(res.status);
        statuses.add(res.status);
      }
      expect(statuses.size, `${r.pattern} ne smije zavisiti od aktera`).toBe(1);
    });
  }
  it('/adminSs: gost 200; prijavljen se preusmjerava na /admin; deaktiviran/istekao ostaju na prijavi', async () => {
    expect((await call('GET', '/adminSs', 'guest')).status).toBe(200);
    for (const a of ['forged', 'banned', 'expired'] as const) expect((await call('GET', '/adminSs', a)).status, a).toBe(200);
    for (const a of ['admin', 'owner'] as const) {
      const res = await call('GET', '/adminSs', a);
      expect(res.status).toBe(307);
      expect(new URL(res.headers.get('location')!, BASE).pathname).toBe('/admin');
    }
  });
});

const isNotFoundDigest = (d: unknown) => /NEXT_HTTP_ERROR_FALLBACK;404/.test(String(d));
const redirectsToLogin = (res: Response) => res.status === 307 && new URL(res.headers.get('location')!, BASE).pathname === '/adminSs';

describe('ponašanje: stranice (admin i owner nivo)', () => {
  const pages = discoverRoutes().filter((r) => r.kind === 'page' && (ROUTE_ACCESS[r.pattern] === 'admin' || ROUTE_ACCESS[r.pattern] === 'owner'));
  it('postoje zaštićene stranice obe vrste', () => {
    expect(new Set(pages.map((p) => ROUTE_ACCESS[p.pattern]))).toEqual(new Set(['admin', 'owner']));
  });
  for (const p of pages) {
    const level = ROUTE_ACCESS[p.pattern] as AccessLevel;
    it(`${p.pattern} [${level}]`, async () => {
      const guest = await call('GET', fill(p.pattern), 'guest');
      expect(guest.status, 'gost bez kolačića: 404, bez preusmjeravanja').toBe(404);
      for (const a of ['forged', 'banned', 'expired'] as const) {
        const res = await call('GET', fill(p.pattern), a);
        expect(redirectsToLogin(res), `${a} → /adminSs (status ${res.status})`).toBe(true);
      }
      const adminRes = await call('GET', fill(p.pattern), 'admin');
      expect(adminRes.status).toBe(level === 'admin' ? 200 : 404);
      const ownerRes = await call('GET', fill(p.pattern), 'owner');
      expect(ownerRes.status).toBe(200);
      if (level === 'admin') expect(await adminRes.text()).toContain('Administracija');
    });
  }
  it('forged kolačić prolazi proxy.ts (UX), ali ga odbija stranica: proxy nije autorizacija', async () => {
    const res = await call('GET', '/admin', 'forged');
    expect(redirectsToLogin(res)).toBe(true);
    // Bez ikakvog kolačića redirect dolazi iz proxyja i nosi ?next=; sa lažnim iz stranice (bez ?next=)
    expect((await call('GET', '/admin', 'guest')).status).toBe(404); // bez kolačića: 404 iz proxyja, bez preusmjeravanja
    expect(new URL(res.headers.get('location')!, BASE).search).toBe('');
  });
});

describe('ponašanje: Route Handleri (admin nivo) + Origin', () => {
  const handlers = discoverRoutes().filter((r) => r.kind === 'handler' && (ROUTE_ACCESS[r.pattern] === 'admin' || ROUTE_ACCESS[r.pattern] === 'owner'));
  for (const hnd of handlers) {
    const level = ROUTE_ACCESS[hnd.pattern] as AccessLevel;
    const method = hnd.methods[0]!;
    it(`${method} ${hnd.pattern} [${level}]`, async () => {
      for (const a of ['guest', 'forged', 'banned', 'expired'] as const) expect((await call(method, hnd.pattern, a)).status, a).toBe(401);
      // „stigao do handlera“: 501 (probni handler) ili 400 (pravi handler bez parametara; autorizacija je prošla)
      const reached = (st: number) => [400, 501].includes(st);
      const adminStatus = (await call(method, hnd.pattern, 'admin')).status;
      expect(level === 'admin' ? reached(adminStatus) : adminStatus === 403, `admin: ${adminStatus}`).toBe(true);
      const ownerStatus = (await call(method, hnd.pattern, 'owner')).status;
      expect(reached(ownerStatus), `owner: ${ownerStatus}`).toBe(true);
    });
    it(`${hnd.pattern}: Origin se provjerava prije svega ostalog`, async () => {
      for (const origin of ['http://evil.example', 'null', `${BASE}.evil.example`, 'http://127.0.0.1:9999']) {
        expect((await call(method, hnd.pattern, 'admin', { origin })).status, origin).toBe(403);
      }
      const noOrigin = await fetch(BASE + hnd.pattern, { method, headers: { cookie: cookies.admin! } });
      expect(noOrigin.status).toBe(403);
      expect([400, 501]).toContain((await call(method, hnd.pattern, 'admin', { origin: BASE })).status);
    });
    it(`${hnd.pattern}: nepodržane metode ne zaobilaze zaštitu`, async () => {
      for (const m of ['GET', 'PUT', 'DELETE'].filter((x) => !hnd.methods.includes(x))) {
        const res = await call(m, hnd.pattern, 'guest');
        expect([401, 403, 405], m).toContain(res.status);
        expect(res.status, m).not.toBe(501);
      }
    });
  }
});

describe('ponašanje: self-protected rute', () => {
  it('Better Auth: javna registracija odbijena, ne kreira korisnika', async () => {
    const res = await fetch(`${BASE}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: BASE, 'x-forwarded-for': freshIp() },
      body: JSON.stringify({ email: emailOf('mx-signup'), password: STRONG, name: 'x', role: 'owner' }),
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await env.owner`SELECT 1 FROM "user" WHERE email = ${emailOf('mx-signup')}`).toHaveLength(0);
  });
  it('Better Auth: get-session, list-sessions i update-user nisu izloženi preko HTTP-a (allowlist, nalazi 6 i 8)', async () => {
    for (const a of ['guest', 'admin'] as const) {
      expect((await call('GET', '/api/auth/get-session', a)).status, `get-session ${a}`).toBe(404);
      expect((await call('GET', '/api/auth/list-sessions', a)).status, `list-sessions ${a}`).toBe(404);
      expect((await call('POST', '/api/auth/update-user', a)).status, `update-user ${a}`).toBe(404);
    }
  });
  it('Better Auth: tuđe/administrativne operacije nisu izložene (nema list-users, set-role, ban)', async () => {
    for (const p of ['/api/auth/admin/list-users', '/api/auth/admin/set-role', '/api/auth/admin/ban-user']) {
      for (const a of ['guest', 'admin', 'owner'] as const) {
        const res = await call(a === 'guest' ? 'GET' : 'POST', p, a);
        expect(res.status, `${a} ${p}`).toBe(404);
      }
    }
  });
});

// ---- Ponašanje: Server Actions (u procesu, sa stvarnim sesijama) ------------------------------------------------------
let currentHeaders = new Headers();
vi.mock('next/headers', () => ({ headers: async () => currentHeaders, cookies: async () => ({ has: (n: string) => new RegExp(`(^|;\\s*)${n.replace(/\./g, '\\.')}=`).test(currentHeaders.get('cookie') ?? '') }) }));

describe('ponašanje: Server Actions', () => {
  // Akcije sa posebnom probom (odjava: „izvršena“ ⇔ sesija ugašena). SVE OSTALE (nove akcije) prolaze GENERIČKU probu bez
  // ikakve ručne registracije: poziva se bez argumenata, a „izvršena“ znači da je tijelo akcije doseglo iza omotača
  // (nije redirect na /adminSs niti AccessDeniedError). Loš ulaz akcija vraća kao poruku, ne kao grešku, pa je to bezbjedno.
  type Mod = Record<string, (...a: never[]) => Promise<unknown>>;
  interface Probe { run: (mod: Mod, name: string) => Promise<unknown>; killsOwnSession: boolean; generic?: boolean }
  const PROBES: Record<string, Probe> = {
    'src/app/admin/actions.ts#signOutAction': { run: (mod) => mod.signOutAction!(), killsOwnSession: true },
  };
  const GENERIC: Probe = { run: (mod, name) => (mod[name] as () => Promise<unknown>)(), killsOwnSession: true, generic: true };
  const isAuthError = (e: unknown) => /NEXT_REDIRECT.*\/adminSs|NEXT_HTTP_ERROR_FALLBACK;404/.test(String((e as { digest?: string } | null)?.digest)) || (e as Error | null)?.name === 'AccessDeniedError';
  const alive = async (cookie: string) => Boolean(await h.auth.api.getSession({ headers: new Headers({ cookie }) }));

  it('nova Server Action ulazi u matricu automatski: ima nivo i generičku probu bez ručne registracije', () => {
    const generic = Object.keys(ACTION_ACCESS).filter((k) => !(k in PROBES));
    expect(generic.length).toBeGreaterThan(0);
    for (const k of generic) expect(ACTION_ACCESS[k], k).toBeDefined();
  });

  for (const [key, level] of Object.entries(ACTION_ACCESS)) {
    it(`${key} [${level}]`, async () => {
      const [file] = key.split('#');
      const mod = (await import(/* @vite-ignore */ `../../${file}`)) as Mod;
      const [, name] = key.split('#');
      const probe: Probe = PROBES[key] ?? GENERIC;
      const run = async (actor: Actor) => {
        // Generičke probe ne gase sesije, pa dijele sesije iz beforeAll (limit prijava po emailu bi inače pao pri više akcija).
        const own = actor === 'admin' || actor === 'owner' ? (probe.generic ? cookies[actor]! : await login(`mx-${actor}`)) : cookies[actor];
        const controls = probe.generic ? [cookies.admin!, cookies.owner!] : [await login('mx-admin'), await login('mx-owner')];
        currentHeaders = new Headers(own ? { cookie: own, origin: BASE } : {});
        const err = await probe.run(mod, name!).then(() => null, (e: Error) => e);
        const ownAlive = own && (actor === 'admin' || actor === 'owner') ? await alive(own) : true;
        const controlsAlive = (await Promise.all(controls.map(alive))).every(Boolean);
        // za ovlaštenog: izvršeno ⇔ vlastita sesija ugašena; za neovlaštenog: izvršeno ⇔ ikoja kontrolna ugašena
        const executed = probe.generic ? !isAuthError(err) : actor === 'admin' || actor === 'owner' ? !ownAlive : !controlsAlive;
        return { err, executed };
      };
      for (const a of ['guest', 'forged', 'banned', 'expired'] as const) {
        const r = await run(a);
        const digest = (r.err as { digest?: string } | null)?.digest;
        if (a === 'guest') expect(isNotFoundDigest(digest), 'gost bez kolačića: 404').toBe(true);
        else expect(String(digest), a).toMatch(/NEXT_REDIRECT.*\/adminSs/);
        expect(r.executed, `${a}: radnja se ne smije izvršiti`).toBe(false);
      }
      const allowed: Actor[] = level === 'owner' ? ['owner'] : ['admin', 'owner'];
      for (const a of allowed) expect((await run(a)).executed, `${a}: radnja mora proći`).toBe(probe.killsOwnSession);
      if (level === 'owner') {
        const r = await run('admin');
        expect((r.err as Error).name).toBe('AccessDeniedError');
        expect(r.executed).toBe(false);
      }
    });
  }
});

// ---- Omotači: nivo 'owner' (nema stvarne owner rute u fazi 4, pa se provjerava sam omotač sa stvarnim sesijama) -----------
describe('omotači adminRoute/ownerRoute/adminAction/ownerAction', () => {
  beforeAll(async () => {
    cookies.admin = await login('mx-admin');
    cookies.owner = await login('mx-owner');
  });
  it('owner nivo: gost 401/redirect, admin 403/AccessDenied, owner prolazi; Origin za mutacije', async () => {
    const { adminRoute, ownerRoute, ownerAction, adminAction } = await import('@/lib/server/authz');
    const ok = () => new Response('ok');
    const adminR = adminRoute(ok);
    const ownerR = ownerRoute(ok);
    const req = (actor: Actor, method = 'POST', origin: string | null = BASE) =>
      new Request(BASE + '/x', { method, headers: { ...(cookies[actor] ? { cookie: cookies[actor]! } : {}), ...(origin ? { origin } : {}) } });
    for (const a of ['guest', 'forged', 'banned', 'expired'] as const) {
      expect((await ownerR(req(a), undefined)).status, a).toBe(401);
      expect((await adminR(req(a), undefined)).status, a).toBe(401);
    }
    expect((await ownerR(req('admin'), undefined)).status).toBe(403);
    expect((await ownerR(req('owner'), undefined)).status).toBe(200);
    expect((await adminR(req('admin'), undefined)).status).toBe(200);
    expect((await ownerR(req('owner', 'POST', 'http://evil.example'), undefined)).status).toBe(403);
    expect((await ownerR(req('owner', 'POST', null), undefined)).status).toBe(403);
    expect((await ownerR(req('owner', 'GET', null), undefined)).status).toBe(200); // čitanje ne traži Origin
    expect((await ownerR(req('owner'), undefined)).headers.get('cache-control')).toBe('no-store');

    const act = ownerAction(async (staff) => staff.role);
    const actA = adminAction(async (staff) => staff.id);
    const run = async (actor: Actor, a: () => Promise<unknown>, origin: string | null = BASE) => {
      currentHeaders = new Headers({ ...(cookies[actor] ? { cookie: cookies[actor]! } : {}), ...(origin ? { origin } : {}) });
      return a().then((v) => ({ v }), (e: { digest?: string; name?: string }) => ({ e }));
    };
    for (const a of ['guest', 'forged', 'banned', 'expired'] as const) {
      const expected = a === 'guest' ? /NEXT_HTTP_ERROR_FALLBACK;404/ : /NEXT_REDIRECT.*adminSs/; // gost bez kolačića: 404
      expect(String(((await run(a, act)) as { e: { digest?: string } }).e.digest), a).toMatch(expected);
      expect(String(((await run(a, actA)) as { e: { digest?: string } }).e.digest), a).toMatch(expected);
    }
    expect(((await run('admin', act)) as { e: { name: string } }).e.name).toBe('AccessDeniedError');
    expect(await run('owner', act)).toEqual({ v: 'owner' });
    expect(await run('admin', actA)).toMatchObject({ v: expect.any(String) });
    // Origin je obavezan i za Actions (tačna šema + host + port), i za ovlaštenog korisnika
    for (const origin of [null, 'http://evil.example', BASE.replace('http:', 'https:')]) {
      expect(((await run('owner', act, origin)) as { e: { name: string } }).e.name, String(origin)).toBe('AccessDeniedError');
    }
  });

  it('uloga dolazi samo iz baze: promjena role u bazi djeluje odmah, zahtjev ne može da je nametne', async () => {
    const { ownerRoute } = await import('@/lib/server/authz');
    const ownerR = ownerRoute(() => new Response('ok'));
    const mk = () => new Request(BASE + '/x', { method: 'GET', headers: { cookie: cookies.admin!, 'x-role': 'owner', 'x-ac-role': 'owner' } });
    expect((await ownerR(mk(), undefined)).status).toBe(403);
    await env.owner`UPDATE "user" SET role = 'owner' WHERE email = ${emailOf('mx-admin')}`;
    expect((await ownerR(mk(), undefined)).status).toBe(200);
    await env.owner`UPDATE "user" SET role = 'admin' WHERE email = ${emailOf('mx-admin')}`;
    expect((await ownerR(mk(), undefined)).status).toBe(403);
  });
});
