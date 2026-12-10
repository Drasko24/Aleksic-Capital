// Faza 5: prave Server Actions preko HTTP-a na `next start` (.next-test) nad *_test bazom, sa stvarnom sesijom.
// Nema test-helper rute: invalidacija je ona koju zovu same Actions (`updateTag`). Pokriva: prvi javni zahtjev poslije
// mutacije (lista, detalj, početna, sitemap, API), eksplicitni Data Cache uz force-dynamic detalj, izolaciju keša
// između dvije baze na ISTOM buildu bez brisanja keša, neuspjeh commita (bez invalidacije), loš unos (nikad 5xx),
// neautorizovane aktere i Origin.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { discoverActions } from '../helpers/discovery';
import { callAction, ACTIONS_FILE, form, validFields, type ActionResponse } from '../helpers/server-action';
import { DIST, startServer, type TestServer } from '../helpers/next-server';
import { cleanTestData, connect, emailOf, freshIp, makeAuth, makeUser, STRONG } from '../helpers/auth-env';
import { assertTestDatabase, testUrls, withDatabase } from '../db/guard';

const env = connect();
const PORT_A = 3341;
const PORT_B = 3342;
const BASE = `http://127.0.0.1:${PORT_A}`;
const SLUG_PREFIX = 'p5http';
const B_DB = 'aleksic_capital_b_test';
const urls = testUrls();
const B_APP = assertTestDatabase(withDatabase(urls.app, B_DB), 'B app');
const B_OWNER = assertTestDatabase(withDatabase(urls.owner, B_DB), 'B owner');
const ownerB = postgres(B_OWNER, { max: 1, connect_timeout: 5, onnotice: () => {} });

let server: TestServer;
let cookie = '';
const h = makeAuth(env, {}, BASE);

interface State { ok: boolean; message?: string; warning?: string; errors?: Record<string, string>; id?: string }
const act = (name: string, args: unknown[], o: { cookie?: string | null; origin?: string | null; base?: string } = {}): Promise<ActionResponse<State>> =>
  callAction<State>(ACTIONS_FILE, name, args, { base: o.base ?? BASE, dist: DIST, cookie: o.cookie === null ? undefined : (o.cookie ?? cookie), origin: o.origin });

const get = (p: string, base = BASE) => fetch(base + p, { redirect: 'manual' });
const text = async (p: string, base = BASE) => (await get(p, base)).text();
async function login(name: string, base = BASE): Promise<string> {
  const res = await fetch(`${base}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base, 'x-forwarded-for': freshIp() },
    body: JSON.stringify({ email: emailOf(name), password: STRONG }),
  });
  expect(res.status).toBe(200);
  return res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}
const row = async (id: string) => (await env.owner`SELECT * FROM property WHERE id = ${id}`)[0];
const addImage = (id: string) =>
  env.owner`INSERT INTO property_image (property_id, storage_key, width, height, alt, position) VALUES (${id}, ${`properties/${id}/${crypto.randomUUID()}`}, 800, 600, 'Probna fotografija', 0)`;
const idFromRedirect = (r: ActionResponse<State>) => /\/admin\/nekretnine\/([^/?;]+)/.exec(r.redirect ?? '')?.[1] ?? '';

/** Prisustvo oglasa na svih pet javnih površina. */
async function surfaces(id: string, slug: string, title: string) {
  const detail = await get(`/nekretnine/${slug}`);
  const api = (await (await get(`/api/nekretnine?ids=${id}`)).json()) as { items: { title: string }[] };
  return {
    list: (await text('/prodaja')).includes(title),
    detail: detail.status === 200 && (await detail.text()).includes(title),
    detailStatus: detail.status,
    home: (await text('/')).includes(title),
    sitemap: (await text('/sitemap.xml')).includes(slug),
    api: api.items.map((i) => i.title).includes(title),
  };
}
const ALL = { list: true, detail: true, home: true, sitemap: true, api: true } as const;
const NONE = { list: false, detail: false, home: false, sitemap: false, api: false } as const;
const present = (s: Awaited<ReturnType<typeof surfaces>>) => ({ list: s.list, detail: s.detail, home: s.home, sitemap: s.sitemap, api: s.api });

async function cleanAll() {
  await env.owner`DELETE FROM audit_log WHERE entity = 'property' AND entity_id IN (SELECT id FROM property WHERE slug LIKE ${SLUG_PREFIX + '%'})`;
  await env.owner`DELETE FROM property WHERE slug LIKE ${SLUG_PREFIX + '%'}`;
  await ownerB`DELETE FROM property WHERE slug LIKE ${SLUG_PREFIX + '%'}`;
  await cleanTestData(env);
}

beforeAll(async () => {
  await cleanTestData(env);
  const m = spawnSync(process.execPath, ['scripts/migrate.mjs'], { env: { ...process.env, MIGRATE_DATABASE_URL: B_OWNER }, encoding: 'utf8' });
  if (m.status !== 0) throw new Error('Migracije druge test baze nisu uspjele: ' + m.stdout + m.stderr);
  await env.owner`DELETE FROM property WHERE slug LIKE ${SLUG_PREFIX + '%'}`;
  await ownerB`DELETE FROM property WHERE slug LIKE ${SLUG_PREFIX + '%'}`;
  await makeUser(h.auth, 'p5-admin', 'admin');
  await makeUser(h.auth, 'p5-expired', 'admin');
  server = await startServer(PORT_A, { TRUSTED_PROXIES: '127.0.0.1' });
  cookie = await login('p5-admin');
}, 240_000);

afterAll(async () => {
  await server?.stop();
  await cleanAll();
  await ownerB.end();
  await env.app.end();
  await env.owner.end();
});

describe('test helper ruta je uklonjena', () => {
  it('POST /api/test-helpers/invalidate je 404 (ruta ne postoji), čak i uz sva zaglavlja', async () => {
    const r = await fetch(`${BASE}/api/test-helpers/invalidate`, { method: 'POST', headers: { 'x-test-token': 'bilo-sta', cookie } });
    expect(r.status).toBe(404);
  });
});

describe('prvi javni zahtjev poslije svake mutacije vraća novu verziju (stvarne Server Actions)', () => {
  let id = '';
  let slug = '';
  const t = (v: string) => `P5http Stan ${v}`;

  it('kreiranje nacrta: redirect na uređivanje, nacrt nije javan; objava je odbijena dok nema fotografije (direktan poziv)', async () => {
    expect(await surfaces('x', `${SLUG_PREFIX}-stan-v1`, t('v1'))).toMatchObject({ ...NONE, detailStatus: 404 }); // zagrijava keš
    const created = await act('createPropertyAction', [null, form(validFields({ title: t('v1') }))]);
    expect(created.status).toBe(200);
    id = idFromRedirect(created);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    slug = (await row(id))!.slug as string;
    expect(slug).toBe(`${SLUG_PREFIX}-stan-v1`);
    expect(await row(id)).toMatchObject({ publication: 'draft', is_demo: false });
    expect(present(await surfaces(id, slug, t('v1')))).toEqual(NONE);

    const blocked = await act('publishPropertyAction', [id]);
    expect(blocked.value).toMatchObject({ ok: false, message: expect.stringMatching(/fotografij/i) });
    expect((await row(id))!.publication).toBe('draft');
    expect(present(await surfaces(id, slug, t('v1')))).toEqual(NONE);
  });

  it('objava: lista, detalj, početna, sitemap i API odmah pokazuju oglas', async () => {
    await addImage(id); // u fazi 6 ovo radi upload; ovdje ga simulira direktan upis
    const r = await act('publishPropertyAction', [id]);
    expect(r.value).toMatchObject({ ok: true, message: 'Oglas je objavljen.' });
    expect(present(await surfaces(id, slug, t('v1')))).toEqual(ALL);
    expect(await row(id)).toMatchObject({ publication: 'published', slug_locked: true });
  });

  it('izmjena naslova: prvi zahtjev pokazuje novi naslov, stari nestaje svuda', async () => {
    const r = await act('updatePropertyAction', [id, null, form(validFields({ title: t('v2') }))]);
    expect(r.value).toMatchObject({ ok: true });
    expect(present(await surfaces(id, slug, t('v2')))).toEqual(ALL);
    expect(present(await surfaces(id, slug, t('v1')))).toEqual({ ...NONE, sitemap: true }); // sitemap sadrži slug, ne naslov
  });

  it('eksplicitni Data Cache radi i uz force-dynamic detalj: izmjena u bazi bez Action-a se NE vidi, poslije Action-a se vidi', async () => {
    await env.owner`UPDATE property SET title = ${t('v3-bez-invalidacije')} WHERE id = ${id}`;
    const stale = await surfaces(id, slug, t('v2'));
    expect(present(stale)).toEqual(ALL); // keš je aktivan: detalj (force-dynamic), lista, početna i API još drže v2
    expect(present(await surfaces(id, slug, t('v3-bez-invalidacije')))).toEqual({ ...NONE, sitemap: true });
    const r = await act('updatePropertyAction', [id, null, form(validFields({ title: t('v4') }))]);
    expect(r.value).toMatchObject({ ok: true });
    expect(present(await surfaces(id, slug, t('v4')))).toEqual(ALL);
    expect(present(await surfaces(id, slug, t('v3-bez-invalidacije')))).toEqual({ ...NONE, sitemap: true });
  });

  it('dostupnost „prodato“: nestaje iz liste i početne, detalj ostaje (sa oznakom); povratak vraća u listu', async () => {
    expect((await act('setAvailabilityAction', [id, null, form({ availability: 'sold' })])).value).toMatchObject({ ok: true });
    const sold = await surfaces(id, slug, t('v4'));
    expect(sold).toMatchObject({ list: false, home: false, detail: true, sitemap: true, api: true });
    expect(await text(`/nekretnine/${slug}`)).toContain('Prodato');
    expect((await act('setAvailabilityAction', [id, null, form({ availability: 'available' })])).value).toMatchObject({ ok: true });
    expect(present(await surfaces(id, slug, t('v4')))).toEqual(ALL);
  });

  it('istaknuto: poslije Action-a oglas je na prvom mjestu „istaknutih“ na početnoj već na prvom zahtjevu; uklanjanje vraća redosljed', async () => {
    await env.owner`UPDATE property SET featured = false WHERE featured`;
    // Drugi, NOVIJI objavljeni oglas: bez isticanja on je prvi; istaknut oglas mora preskočiti ispred njega.
    const other = idFromRedirect(await act('createPropertyAction', [null, form(validFields({ title: 'P5http Noviji oglas' }))]));
    await env.owner`UPDATE property SET published_at = now() + interval '2 days' WHERE id = ${other}`;
    await addImage(other);
    expect((await act('publishPropertyAction', [other])).value).toMatchObject({ ok: true });
    const order = async () => {
      const html = await text('/');
      const start = html.indexOf('aria-labelledby="featured-title"');
      const section = html.slice(start, html.indexOf('</section>', start));
      return { mine: section.indexOf(t('v4')), other: section.indexOf('P5http Noviji oglas') };
    };
    const before = await order();
    expect(before.mine, 'oba su u izdvojenoj ponudi').toBeGreaterThan(-1);
    expect(before.other).toBeGreaterThan(-1);
    expect(before.other, 'noviji ide prvi kad ništa nije istaknuto').toBeLessThan(before.mine);
    expect((await act('setFeaturedAction', [id, null, form({ featured: 'true' })])).value).toMatchObject({ ok: true });
    const on = await order();
    expect(on.mine, 'istaknut oglas je ispred novijeg već na prvom zahtjevu').toBeLessThan(on.other);
    expect((await act('setFeaturedAction', [id, null, form({ featured: 'false' })])).value).toMatchObject({ ok: true });
    const off = await order();
    expect(off.other).toBeLessThan(off.mine);
  });

  it('arhiviranje: oglas nestaje svuda (detalj 404), ponovna objava ga vraća na prvom zahtjevu', async () => {
    expect((await act('archivePropertyAction', [id])).value).toMatchObject({ ok: true });
    expect(await surfaces(id, slug, t('v4'))).toMatchObject({ ...NONE, detailStatus: 404 });
    expect((await act('publishPropertyAction', [id])).value).toMatchObject({ ok: true });
    expect(present(await surfaces(id, slug, t('v4')))).toEqual(ALL);
  });

  it('brisanje: objavljen se ne briše; nacrt se briše uz potvrdu i redirect', async () => {
    expect((await act('deletePropertyAction', [id, null, form({ confirm: 'obrisi' })])).value).toMatchObject({ ok: false });
    expect(await row(id)).toBeDefined();
    const draft = idFromRedirect(await act('createPropertyAction', [null, form(validFields({ title: t('za-brisanje') }))]));
    const noConfirm = await act('deletePropertyAction', [draft, null, form({})]);
    expect(noConfirm.value).toMatchObject({ ok: false, message: 'Brisanje nije potvrđeno.' });
    expect(await row(draft)).toBeDefined();
    const del = await act('deletePropertyAction', [draft, null, form({ confirm: 'obrisi' })]);
    expect(del.redirect).toMatch(/^\/admin\?obrisano=1/);
    expect(await row(draft)).toBeUndefined();
  });

  it('Server Actions ostavljaju audit zapis (akter = prijavljeni korisnik)', async () => {
    const log = await env.owner`SELECT action, actor_id FROM audit_log WHERE entity = 'property' AND entity_id = ${id} ORDER BY id`;
    const actions = log.map((l) => l.action);
    for (const a of ['property.created', 'property.published', 'property.updated', 'property.availability_changed', 'property.featured_changed', 'property.archived']) expect(actions).toContain(a);
    const [u] = await env.owner`SELECT id FROM "user" WHERE email = ${emailOf('p5-admin')}`;
    expect(new Set(log.map((l) => l.actor_id))).toEqual(new Set([u!.id]));
  });
});

describe('izolacija Data Cache-a između dvije baze na ISTOM buildu, bez brisanja keša', () => {
  let serverB: TestServer;
  const SLUG = `${SLUG_PREFIX}-isto-ime`;
  const ins = (sql: typeof ownerB, title: string) =>
    sql`INSERT INTO property (id, slug, publication, availability, published_at, is_demo, transaction, kind, structure, title, summary, city, area)
        VALUES (${'p5http-iso-' + title.slice(-1)}, ${SLUG}, 'published', 'available', now(), false, 'sale', 'apartment', 'studio', ${title}, 'Sažetak za provjeru izolacije.', 'tivat', 30)`;

  beforeAll(async () => {
    await ins(env.owner, 'P5http Izolacija iz baze A');
    await ins(ownerB, 'P5http Izolacija iz baze B');
    // Uzrok nestabilnosti: raniji testovi u fajlu griju keš servera A (indeks `catalog`), a ovaj test umeće redove direktno u
    // bazu, bez invalidacije; pa je /prodaja bez novog oglasa kad se test pokrene poslije njih (a prolazi kad se pokrene sam).
    // Zato server A ovdje kreće hladan (novi proces, obrisan keš) NAKON umetanja. Sesija iz DB-a važi i dalje.
    await server.stop();
    server = await startServer(PORT_A, { TRUSTED_PROXIES: '127.0.0.1' });
  }, 120_000);

  afterAll(async () => {
    await serverB?.stop();
  });

  it('isti slug, ista putanja keša, dvije baze: svaka vidi samo svoje podatke', async () => {
    // 1) Server A zagrijava keš (indeks + detalj) iz baze A.
    const aList = await text('/prodaja');
    expect(aList).toContain('Izolacija iz baze A');
    expect(await text(`/nekretnine/${SLUG}`)).toContain('Izolacija iz baze A');
    const cacheDir = `${DIST}/cache/fetch-cache`;
    const entriesBefore = readdirSync(cacheDir).length;
    expect(entriesBefore, 'keš mora biti popunjen (inače test ništa ne dokazuje)').toBeGreaterThan(0);

    // 2) Server B: isti build (.next-test), ista keš direktorija, NIJE obrisana, druga baza.
    serverB = await startServer(PORT_B, { DATABASE_URL: B_APP }, { keepCache: true });
    const baseB = serverB.base;
    expect(readdirSync(cacheDir).length, 'keš nije obrisan pri pokretanju servera B').toBeGreaterThanOrEqual(entriesBefore);

    const bList = await text('/prodaja', baseB);
    const bDetail = await text(`/nekretnine/${SLUG}`, baseB);
    expect(bList).toContain('Izolacija iz baze B');
    expect(bList).not.toContain('Izolacija iz baze A');
    expect(bDetail).toContain('Izolacija iz baze B');
    expect(bDetail).not.toContain('Izolacija iz baze A');
    const bApi = (await (await get('/api/nekretnine?ids=p5http-iso-B', baseB)).json()) as { items: { title: string }[] };
    expect(bApi.items.map((i) => i.title)).toEqual(['P5http Izolacija iz baze B']);
    expect(await text('/sitemap.xml', baseB)).toContain(SLUG);

    // 3) A i dalje vidi samo svoje (B nije pregazio njegov keš).
    expect(await text(`/nekretnine/${SLUG}`)).toContain('Izolacija iz baze A');
    expect(await text('/prodaja')).not.toContain('Izolacija iz baze B');
    // oba servera su morala koristiti isti direktorij keša
    expect(readdirSync(cacheDir).length).toBeGreaterThan(entriesBefore);
  }, 120_000);
});

describe('neuspjeh commita: nema invalidacije, nema izmjene', () => {
  it('ako DB odbije transakciju (audit upis), Action vraća grešku, baza ostaje nepromijenjena i keš NIJE istaknut', async () => {
    const created = await act('createPropertyAction', [null, form(validFields({ title: 'P5http Atomicnost v1' }))]);
    const id = idFromRedirect(created);
    const slug = (await row(id))!.slug as string;
    await addImage(id);
    expect((await act('publishPropertyAction', [id])).value).toMatchObject({ ok: true });
    expect(present(await surfaces(id, slug, 'P5http Atomicnost v1'))).toEqual(ALL);

    // Izmjena direktno u bazi: keš je (ispravno) i dalje star. Ako bi neuspjela Action ipak pozvala updateTag, novi naslov bi se vidio.
    await env.owner`UPDATE property SET title = 'P5http Atomicnost direktno' WHERE id = ${id}`;
    expect((await surfaces(id, slug, 'P5http Atomicnost v1')).detail).toBe(true);

    await env.owner.unsafe(`
      CREATE OR REPLACE FUNCTION p5_http_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.action = 'property.archived' THEN RAISE EXCEPTION 'p5 http test: audit upis ne uspijeva'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER p5_http_fail_audit_trg BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION p5_http_fail_audit();`);
    try {
      const failed = await act('archivePropertyAction', [id]);
      expect(failed.value?.ok ?? false).toBe(false); // nema uspješnog rezultata (server greška)
      expect((await row(id))!.publication).toBe('published'); // rollback
      expect((await env.owner`SELECT 1 FROM audit_log WHERE entity_id = ${id} AND action = 'property.archived'`).length).toBe(0);
      const after = await surfaces(id, slug, 'P5http Atomicnost v1');
      expect(after.detail, 'keš nije istaknut: detalj još pokazuje staru verziju').toBe(true);
      expect((await surfaces(id, slug, 'P5http Atomicnost direktno')).detail, 'invalidacija se nije desila').toBe(false);
    } finally {
      await env.owner.unsafe('DROP TRIGGER IF EXISTS p5_http_fail_audit_trg ON audit_log; DROP FUNCTION IF EXISTS p5_http_fail_audit();');
    }
    // bez greške ista radnja prolazi i keš se ističe na prvom zahtjevu
    expect((await act('archivePropertyAction', [id])).value).toMatchObject({ ok: true });
    expect((await get(`/nekretnine/${slug}`)).status).toBe(404);
  });
});

describe('loš unos: poruke u formi, nikad 5xx', () => {
  const countAll = async () => Number((await env.owner`SELECT count(*)::int AS n FROM property`)[0]!.n);
  const bad: [string, Record<string, string | string[] | boolean | number | undefined>][] = [
    ['prazan naslov', { title: '' }],
    ['negativna površina', { area: '-4' }],
    ['površina nije broj', { area: 'dosta' }],
    ['nepoznat grad', { city: 'niksic' }],
    ['nepoznata ponuda', { transaction: 'zamjena' }],
    ['nepoznata pogodnost', { amenities: ['jacuzzi'] }],
    ['depozit uz prodaju', { deposit: '500' }],
    ['sprat iznad ukupnog', { floor: '9', totalFloors: '3' }],
    ['godina izvan opsega', { yearBuilt: '1700' }],
    ['cijena iznad granice', { price: '99999999999999' }],
    ['nepoznato polje (publication)', { publication: 'published' }],
    ['nepoznato polje (featured)', { featured: 'on' }],
    ['nepoznato polje (isDemo)', { isDemo: 'on' }],
    ['loš slug', { slug: 'Loš Slug!' }],
    ['loš datum', { transaction: 'rent', availableFrom: '2027-13-45' }],
    ['prevelik smallint', { bedrooms: '99999999999' }],
    ['unicode i null bajt', { title: 'Stan\u0000 😀' }],
  ];
  for (const [name, over] of bad) {
    it(`${name}: ok:false uz poruku, HTTP 200, bez upisa`, async () => {
      const before = await countAll();
      const r = await act('createPropertyAction', [null, form(validFields(over))]);
      expect(r.status, name).toBe(200);
      expect(r.value, name).toMatchObject({ ok: false, message: expect.any(String) });
      expect(await countAll()).toBe(before);
    });
  }

  it('isto za izmjenu: loš unos ne mijenja red', async () => {
    const id = idFromRedirect(await act('createPropertyAction', [null, form(validFields({ title: 'P5http Lose izmjene' }))]));
    const before = await row(id);
    for (const [name, over] of bad.filter(([n]) => !/unicode/.test(n))) {
      const r = await act('updatePropertyAction', [id, null, form(validFields({ title: 'P5http Lose izmjene', ...over }))]);
      expect(r.status, name).toBe(200);
      expect(r.value, name).toMatchObject({ ok: false });
    }
    expect(await row(id)).toEqual(before);
  });

  it('pogrešan oblik argumenata (bez forme, objekat umjesto forme, čudni id) → ok:false, nikad 5xx', async () => {
    const cases: unknown[][] = [[], [null], [null, null], [{}, {}], ['x'], ['a'.repeat(5000), null, form(validFields())], [42, null, form({})], [null, { title: 'x' }]];
    for (const name of ['createPropertyAction', 'updatePropertyAction', 'publishPropertyAction', 'archivePropertyAction', 'setAvailabilityAction', 'setFeaturedAction', 'deletePropertyAction']) {
      for (const args of cases) {
        const r = await act(name, args);
        expect(r.status, `${name} ${JSON.stringify(args)}`).toBeLessThan(500);
        if (r.value) expect(r.value.ok, name).toBe(false);
      }
    }
  });

  it('nepostojeći oglas: poruka, ne 404/500', async () => {
    for (const name of ['publishPropertyAction', 'archivePropertyAction']) expect((await act(name, ['ne-postoji'])).value).toMatchObject({ ok: false, message: 'Oglas ne postoji.' });
    expect((await act('setAvailabilityAction', ['ne-postoji', null, form({ availability: 'sold' })])).value).toMatchObject({ ok: false });
    expect((await act('setAvailabilityAction', ['ne-postoji', null, form({ availability: 'nista' })])).value).toMatchObject({ ok: false });
  });
});

describe('neautorizovani akteri: nijedna Action (otkrivene automatski) ne mijenja bazu', () => {
  const snapshot = async () => ({
    props: (await env.owner`SELECT md5(string_agg(p::text, '|' ORDER BY id)) AS h, count(*)::int AS n FROM property p`)[0],
    audit: (await env.owner`SELECT count(*)::int AS n FROM audit_log WHERE entity = 'property'`)[0]!.n,
  });
  it('gost, falsifikovan kolačić i istekla sesija: sve akcije iz fajla akcija, sa „maksimalnim“ valjanim argumentima', async () => {
    const id = idFromRedirect(await act('createPropertyAction', [null, form(validFields({ title: 'P5http Autorizacija' }))]));
    await addImage(id);
    const expired = await login('p5-expired');
    await env.owner`UPDATE session SET created_at = now() - interval '25 hours', expires_at = now() + interval '5 hours' WHERE user_id = (SELECT id FROM "user" WHERE email = ${emailOf('p5-expired')})`;
    const actors: [string, string | null][] = [['gost', null], ['falsifikovan', 'ac.session_token=falsifikovano.vrijednost'], ['istekao', expired]];
    const names = discoverActions().filter((a) => a.file === ACTIONS_FILE).map((a) => a.key.split('#')[1]!); // nova akcija ulazi automatski
    expect(names.length).toBeGreaterThanOrEqual(7);
    const full = () => form({ ...validFields({ title: 'P5http Napad' }), availability: 'sold', featured: 'true', confirm: 'obrisi' });
    const before = await snapshot();
    for (const [actor, c] of actors) {
      for (const name of names) {
        for (const args of [[null, full()], [id, null, full()], [id]] as unknown[][]) {
          const r = await act(name, args, { cookie: c });
          expect(r.status, `${actor} ${name}`).toBeLessThan(500);
          expect(r.value?.ok ?? false, `${actor} ${name}`).toBe(false);
          expect(r.redirect === null || r.redirect.startsWith('/adminSs'), `${actor} ${name}: ${r.redirect}`).toBe(true);
        }
      }
    }
    expect(await snapshot()).toEqual(before);
    // kontrola: isti pozivi sa važećom sesijom rade (test nije slijep)
    expect((await act('setFeaturedAction', [id, null, form({ featured: 'false' })])).value).toMatchObject({ ok: true });
  });
});

describe('Server Actions Origin (direktno, bez proxyja)', () => {
  it('tuđi Origin je odbijen i ništa se ne upisuje; ispravan prolazi', async () => {
    const n = async () => Number((await env.owner`SELECT count(*)::int AS n FROM property`)[0]!.n);
    const before = await n();
    for (const origin of ['http://evil.example', 'null', `${BASE}.evil.example`, 'http://127.0.0.1:9999']) {
      const r = await act('createPropertyAction', [null, form(validFields({ title: 'P5http Tudji origin' }))], { origin });
      expect(r.redirect, origin).toBeNull();
      expect(r.value?.ok ?? false, origin).toBe(false);
      expect(await n(), origin).toBe(before);
    }
    const ok = await act('createPropertyAction', [null, form(validFields({ title: 'P5http Ispravan origin' }))], { origin: BASE });
    expect(ok.redirect).toMatch(/\/admin\/nekretnine\//);
    expect(await n()).toBe(before + 1);
  });
});

describe('admin stranice se renderuju (sa stvarnom sesijom)', () => {
  it('lista, nova forma, uređivanje i pregled: 200 i očekivan sadržaj; nepostojeći id 404', async () => {
    const id = idFromRedirect(await act('createPropertyAction', [null, form(validFields({ title: 'P5http Stranice' }))]));
    const page = (p: string) => fetch(BASE + p, { headers: { cookie }, redirect: 'manual' });
    const list = await page('/admin?q=P5http+Stranice');
    expect(list.status).toBe(200);
    expect(await list.text()).toContain('P5http Stranice');
    expect((await page('/admin/nekretnine/nova')).status).toBe(200);
    const edit = await page(`/admin/nekretnine/${id}`);
    expect(edit.status).toBe(200);
    const html = await edit.text();
    expect(html).toContain('P5http Stranice');
    expect(html).toMatch(/fotografij/i); // razlog zaključane objave je prikazan
    const preview = await page(`/admin/nekretnine/${id}/pregled`);
    expect(preview.status).toBe(200);
    expect(await preview.text()).toContain('Pregled prije objave');
    expect((await page('/admin/nekretnine/ne-postoji')).status).toBe(404);
    expect((await page('/admin/nekretnine/ne-postoji/pregled')).status).toBe(404);
    expect(list.headers.get('cache-control')).toMatch(/no-store|no-cache|private/);
  });
});
