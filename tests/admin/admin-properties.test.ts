// Faza 5: servisni sloj admin CRUD-a nad *_test bazom (ac_app, bez DDL): transakcije, audit, statusi, slug, istaknuti, gate.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import { parsePropertyInput, type PropertyInput } from '@/lib/admin/property-input';
import { createProperty, deleteDraft, getAdminProperty, listAdminProperties, PAGE_SIZE, setAvailability, setFeatured, setPublication, updateProperty } from '@/lib/server/admin-properties';
import { CACHE_WARNING, finalizeMutation } from '@/lib/server/admin-mutation';
import { testUrls } from '../db/guard';

const urls = testUrls();
const owner = postgres(urls.owner, { max: 1, connect_timeout: 5, onnotice: () => {} });
const app = postgres(urls.app, { max: 12, connect_timeout: 5, onnotice: () => {} });
const db = drizzle(app, { schema });
const ACTOR = 'p5-actor';
const P = 'p5db';

const ctx = { cities: ['tivat', 'budva', 'podgorica', 'bar'], agents: [] as string[] };
function input(over: Record<string, unknown> = {}): PropertyInput {
  const r = parsePropertyInput(
    { title: 'Probni stan', summary: 'Probni sažetak oglasa.', description: ['Opis.'], transaction: 'sale', kind: 'apartment', structure: 'studio', city: 'tivat', area: '40', amenities: [], priceNegotiable: false, ...over },
    ctx,
  );
  if (!r.ok) throw new Error('neispravan fixture: ' + JSON.stringify(r.errors));
  return r.value;
}
async function mk(over: Record<string, unknown> = {}) {
  const r = await createProperty(db, ACTOR, input(over));
  if (!r.ok) throw new Error('kreiranje nije uspjelo: ' + r.message);
  return r;
}
const addImage = (id: string) =>
  owner`INSERT INTO property_image (property_id, storage_key, width, height, alt, position) VALUES (${id}, ${`properties/${id}/${crypto.randomUUID()}`}, 800, 600, 'Probna fotografija', 0)`;
const row = async (id: string) => (await owner`SELECT * FROM property WHERE id = ${id}`)[0];
const auditOf = (id: string) => owner`SELECT action, actor_id, entity, entity_id, details FROM audit_log WHERE entity = 'property' AND entity_id = ${id} ORDER BY id`;

let featuredBackup: string[] = [];
async function clean() {
  await owner`DELETE FROM audit_log WHERE entity = 'property' AND (entity_id IN (SELECT id FROM property WHERE title LIKE ${P + '%'} OR title LIKE 'Probni%') OR actor_id = ${ACTOR})`;
  await owner`DELETE FROM property WHERE title LIKE ${P + '%'} OR title LIKE 'Probni%' OR slug LIKE 'p5-%'`;
}

beforeAll(async () => {
  await clean();
  // Test baza: ranije istaknuti oglasi se privremeno gase (granica 6 je globalna), pa se vraćaju.
  featuredBackup = (await owner`SELECT id FROM property WHERE featured`).map((r) => r.id as string);
  await owner`UPDATE property SET featured = false WHERE featured`;
});
afterAll(async () => {
  await clean();
  if (featuredBackup.length) await owner`UPDATE property SET featured = true WHERE id IN ${owner(featuredBackup)}`;
  await owner.end();
  await app.end();
});

describe('kreiranje', () => {
  it('nacrt sa automatskim slugom; isti naslov dobija sufiks; audit zapis u istoj transakciji', async () => {
    const a = await mk({ title: 'Probni stan Đenovići' });
    const b = await mk({ title: 'Probni stan Đenovići' });
    const [ra, rb] = [await row(a.id), await row(b.id)];
    expect(ra!.slug).toBe('probni-stan-djenovici');
    expect(rb!.slug).toBe('probni-stan-djenovici-2');
    expect(ra).toMatchObject({ publication: 'draft', availability: 'available', featured: false, slug_locked: false, is_demo: false, published_at: null });
    const log = await auditOf(a.id);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ action: 'property.created', actor_id: ACTOR, entity: 'property', entity_id: a.id });
  });

  it('cijene se čuvaju u centima; „cijena na upit“ je NULL', async () => {
    const a = await mk({ title: 'Probni cijena', price: '125000', deposit: undefined });
    const n = await mk({ title: 'Probni bez cijene', price: '' });
    expect(Number((await row(a.id))!.price_cents)).toBe(12_500_000);
    expect((await row(n.id))!.price_cents).toBeNull();
  });

  it('dupli eksplicitni slug i dupla šifra (bez obzira na slovo) su poruke, ne greške servera', async () => {
    await mk({ title: 'Probni slug', slug: 'p5-zauzet', reference: 'AC-100' });
    const s = await createProperty(db, ACTOR, input({ title: 'Probni slug drugi', slug: 'p5-zauzet' }));
    expect(s).toMatchObject({ ok: false, code: 'conflict', errors: { slug: expect.any(String) } });
    const r = await createProperty(db, ACTOR, input({ title: 'Probni sifra drugi', reference: 'ac-100' }));
    expect(r).toMatchObject({ ok: false, code: 'conflict', errors: { reference: expect.any(String) } });
    expect(await owner`SELECT 1 FROM property WHERE title IN ('Probni slug drugi', 'Probni sifra drugi')`).toHaveLength(0);
  });

  it('paralelno kreiranje istog naslova daje različite slugove', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => createProperty(db, ACTOR, input({ title: 'Probni paralelni' }))));
    expect(results.every((r) => r.ok)).toBe(true);
    const slugs = (await owner`SELECT slug FROM property WHERE title = 'Probni paralelni'`).map((r) => r.slug);
    expect(new Set(slugs).size).toBe(6);
  });
});

describe('izmjena', () => {
  it('mijenja polja, audit nosi samo IMENA promijenjenih polja (ne vrijednosti)', async () => {
    const { id } = await mk({ title: 'Probni izmjena' });
    const r = await updateProperty(db, ACTOR, id, input({ title: 'Probni izmjena novi naslov', price: '99000', city: 'budva' }));
    expect(r).toMatchObject({ ok: true });
    expect(await row(id)).toMatchObject({ title: 'Probni izmjena novi naslov', city: 'budva' });
    const last = (await auditOf(id)).at(-1)!;
    expect(last.action).toBe('property.updated');
    const fields = String((last.details as { fields: string }).fields).split(',').sort();
    expect(fields).toEqual(['city', 'priceCents', 'title']);
    expect(JSON.stringify(last.details)).not.toContain('novi naslov');
  });

  it('slug se mijenja dok nije objavljen; poslije prve objave je zaključan (i ako se objava arhivira)', async () => {
    const { id } = await mk({ title: 'Probni slug lock' });
    await addImage(id);
    expect(await updateProperty(db, ACTOR, id, input({ title: 'Probni slug lock', slug: 'p5-novi-slug' }))).toMatchObject({ ok: true });
    expect((await row(id))!.slug).toBe('p5-novi-slug');
    expect(await setPublication(db, ACTOR, id, 'published')).toMatchObject({ ok: true });
    expect((await row(id))!.slug_locked).toBe(true);
    const locked = await updateProperty(db, ACTOR, id, input({ title: 'Probni slug lock', slug: 'p5-drugi-slug' }));
    expect(locked).toMatchObject({ ok: false, code: 'slug_locked', errors: { slug: expect.any(String) } });
    await setPublication(db, ACTOR, id, 'archived');
    expect(await updateProperty(db, ACTOR, id, input({ title: 'Probni slug lock', slug: 'p5-drugi-slug' }))).toMatchObject({ ok: false, code: 'slug_locked' });
    // isti slug i izostavljen slug ne smetaju
    expect(await updateProperty(db, ACTOR, id, input({ title: 'Probni slug lock', slug: 'p5-novi-slug' }))).toMatchObject({ ok: true });
    expect(await updateProperty(db, ACTOR, id, input({ title: 'Probni slug lock izmijenjen' }))).toMatchObject({ ok: true });
    expect((await row(id))!.slug).toBe('p5-novi-slug');
  });

  it('nepostojeći oglas i nemoguća kombinacija ponude i dostupnosti su poruke', async () => {
    expect(await updateProperty(db, ACTOR, 'ne-postoji', input())).toMatchObject({ ok: false, code: 'not_found' });
    const { id } = await mk({ title: 'Probni prodato' });
    await setAvailability(db, ACTOR, id, 'sold');
    const r = await updateProperty(db, ACTOR, id, input({ title: 'Probni prodato', transaction: 'rent' }));
    expect(r).toMatchObject({ ok: false, code: 'availability' });
    expect((await row(id))!.transaction).toBe('sale');
  });

  it('duplikat šifre pri izmjeni: poruka uz polje, red nepromijenjen', async () => {
    await mk({ title: 'Probni sifra A', reference: 'AC-777' });
    const { id } = await mk({ title: 'Probni sifra B', reference: 'AC-778' });
    const r = await updateProperty(db, ACTOR, id, input({ title: 'Probni sifra B', reference: 'ac-777' }));
    expect(r).toMatchObject({ ok: false, errors: { reference: expect.any(String) } });
    expect((await row(id))!.reference).toBe('AC-778');
  });
});

describe('status objave i uslovi (gate)', () => {
  it('objava bez fotografije je odbijena na serveru (direktan poziv), bez ikakve promjene i bez audita', async () => {
    const { id } = await mk({ title: 'Probni gate' });
    const before = await row(id);
    const r = await setPublication(db, ACTOR, id, 'published');
    expect(r).toMatchObject({ ok: false, code: 'gate' });
    expect((r as { message: string }).message).toMatch(/fotografij/i);
    expect(await row(id)).toEqual(before);
    expect((await auditOf(id)).map((a) => a.action)).toEqual(['property.created']);
  });

  it('sa fotografijom prolazi: published_at i slug_locked se postavljaju; ponovna objava čuva prvi datum', async () => {
    const { id } = await mk({ title: 'Probni objava' });
    await addImage(id);
    expect(await setPublication(db, ACTOR, id, 'published')).toMatchObject({ ok: true });
    const first = await row(id);
    expect(first).toMatchObject({ publication: 'published', slug_locked: true });
    expect(first!.published_at).toBeInstanceOf(Date);
    await setPublication(db, ACTOR, id, 'archived');
    await new Promise((r) => setTimeout(r, 20));
    await setPublication(db, ACTOR, id, 'published');
    expect((await row(id))!.published_at).toEqual(first!.published_at);
    expect((await auditOf(id)).map((a) => a.action)).toEqual(['property.created', 'property.published', 'property.archived', 'property.published']);
  });

  it('zabranjeni prelazi: draft→archived, published→published, nepostojeći oglas', async () => {
    const { id } = await mk({ title: 'Probni prelazi' });
    expect(await setPublication(db, ACTOR, id, 'archived')).toMatchObject({ ok: false, code: 'transition' });
    await addImage(id);
    await setPublication(db, ACTOR, id, 'published');
    expect(await setPublication(db, ACTOR, id, 'published')).toMatchObject({ ok: false, code: 'transition' });
    expect(await setPublication(db, ACTOR, 'ne-postoji', 'published')).toMatchObject({ ok: false, code: 'not_found' });
  });

  it('arhiviranje skida isticanje (property_featured_check)', async () => {
    const { id } = await mk({ title: 'Probni arhiva istaknuto' });
    await addImage(id);
    await setPublication(db, ACTOR, id, 'published');
    await setFeatured(db, ACTOR, id, true);
    expect((await row(id))!.featured).toBe(true);
    expect(await setPublication(db, ACTOR, id, 'archived')).toMatchObject({ ok: true });
    expect((await row(id))!.featured).toBe(false);
  });

  it('dostupnost: prodato samo za prodaju, izdato samo za izdavanje', async () => {
    const sale = await mk({ title: 'Probni dostupnost prodaja' });
    const rent = await mk({ title: 'Probni dostupnost zakup', transaction: 'rent' });
    expect(await setAvailability(db, ACTOR, sale.id, 'rented')).toMatchObject({ ok: false, code: 'availability' });
    expect(await setAvailability(db, ACTOR, rent.id, 'sold')).toMatchObject({ ok: false, code: 'availability' });
    expect(await setAvailability(db, ACTOR, sale.id, 'sold')).toMatchObject({ ok: true });
    expect(await setAvailability(db, ACTOR, rent.id, 'rented')).toMatchObject({ ok: true });
    expect((await auditOf(sale.id)).at(-1)).toMatchObject({ action: 'property.availability_changed', details: { from: 'available', to: 'sold' } });
  });
});

describe('brisanje', () => {
  it('samo draft; objavljen se ne briše; audit ostaje', async () => {
    const d = await mk({ title: 'Probni brisanje draft' });
    expect(await deleteDraft(db, ACTOR, d.id)).toMatchObject({ ok: true });
    expect(await row(d.id)).toBeUndefined();
    expect((await auditOf(d.id)).map((a) => a.action)).toEqual(['property.created', 'property.deleted']);

    const p = await mk({ title: 'Probni brisanje objavljen' });
    await addImage(p.id);
    await setPublication(db, ACTOR, p.id, 'published');
    expect(await deleteDraft(db, ACTOR, p.id)).toMatchObject({ ok: false, code: 'not_draft' });
    await setPublication(db, ACTOR, p.id, 'archived');
    expect(await deleteDraft(db, ACTOR, p.id)).toMatchObject({ ok: false, code: 'not_draft' });
    expect(await row(p.id)).toBeDefined();
    expect(await deleteDraft(db, ACTOR, 'ne-postoji')).toMatchObject({ ok: false, code: 'not_found' });
  });
});

describe('istaknuti: najviše 6, i pri konkurentnim zahtjevima', () => {
  async function published(n: number, tag: string) {
    const ids: string[] = [];
    for (let i = 0; i < n; i++) {
      const { id } = await mk({ title: `Probni ${tag} ${i}` });
      await addImage(id);
      await setPublication(db, ACTOR, id, 'published');
      ids.push(id);
    }
    return ids;
  }
  const featuredCount = async () => Number((await owner`SELECT count(*)::int AS n FROM property WHERE featured`)[0]!.n);

  it('draft i arhiviran ne mogu biti istaknuti', async () => {
    const { id } = await mk({ title: 'Probni draft istaknuto' });
    expect(await setFeatured(db, ACTOR, id, true)).toMatchObject({ ok: false, code: 'not_published' });
  });

  it('sedmi se odbija sekvencijalno; uklanjanje oslobađa mjesto', async () => {
    await owner`UPDATE property SET featured = false WHERE featured`;
    const ids = await published(7, 'seq');
    for (const id of ids.slice(0, 6)) expect(await setFeatured(db, ACTOR, id, true)).toMatchObject({ ok: true });
    expect(await setFeatured(db, ACTOR, ids[6]!, true)).toMatchObject({ ok: false, code: 'featured_limit' });
    expect(await featuredCount()).toBe(6);
    expect(await setFeatured(db, ACTOR, ids[0]!, false)).toMatchObject({ ok: true });
    expect(await setFeatured(db, ACTOR, ids[6]!, true)).toMatchObject({ ok: true });
    expect(await setFeatured(db, ACTOR, ids[6]!, true)).toMatchObject({ ok: true }); // već istaknut: bez promjene
    expect(await featuredCount()).toBe(6);
  });

  it('12 istovremenih zahtjeva (zasebne konekcije): tačno 6 uspije, ostali dobiju poruku, u bazi ostaje 6', async () => {
    await owner`UPDATE property SET featured = false WHERE featured`;
    const ids = await published(12, 'par');
    const results = await Promise.all(ids.map((id) => setFeatured(db, ACTOR, id, true)));
    expect(results.filter((r) => r.ok)).toHaveLength(6);
    expect(results.filter((r) => !r.ok && r.code === 'featured_limit')).toHaveLength(6);
    expect(await featuredCount()).toBe(6);
  });

  it('konkurentno isticanje i uklanjanje ne probija granicu (miješani zahtjevi, više krugova)', async () => {
    await owner`UPDATE property SET featured = false WHERE featured`;
    const ids = await published(10, 'mix');
    for (let round = 0; round < 4; round++) {
      await Promise.all(ids.map((id, i) => setFeatured(db, ACTOR, id, (i + round) % 3 !== 0)));
      expect(await featuredCount()).toBeLessThanOrEqual(6);
    }
  });
});

describe('atomičnost: mutacija i audit u istoj transakciji; invalidacija tek poslije commita', () => {
  it('ako audit upis padne, mutacija se poništava (rollback) i nema audit reda', async () => {
    const { id } = await mk({ title: 'Probni rollback' });
    await addImage(id);
    await owner.unsafe(`
      CREATE OR REPLACE FUNCTION p5_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.action = 'property.published' THEN RAISE EXCEPTION 'p5 test: audit upis ne uspijeva'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER p5_fail_audit_trg BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION p5_fail_audit();`);
    try {
      const before = await row(id);
      await expect(setPublication(db, ACTOR, id, 'published')).rejects.toThrow();
      expect(await row(id)).toEqual(before); // publication i dalje draft, published_at null, slug_locked false
      expect((await row(id))!.publication).toBe('draft');
      expect((await auditOf(id)).map((a) => a.action)).toEqual(['property.created']);
    } finally {
      await owner.unsafe('DROP TRIGGER IF EXISTS p5_fail_audit_trg ON audit_log; DROP FUNCTION IF EXISTS p5_fail_audit();');
    }
    // poslije uklanjanja greške ista operacija prolazi
    expect(await setPublication(db, ACTOR, id, 'published')).toMatchObject({ ok: true });
  });

  it('invalidacija se zove tek poslije commita: u trenutku poziva izmjena je već vidljiva drugoj konekciji', async () => {
    const { id } = await mk({ title: 'Probni invalidacija' });
    // Invalidator je sinhron (kao updateTag); drugoj konekciji se vidljivost izmjene provjerava odmah poslije poziva.
    let calledWith: string[] = [];
    const invalidate = (slugs: string[]) => {
      calledWith = slugs;
    };
    const result = await updateProperty(db, ACTOR, id, input({ title: 'Probni invalidacija nova' }));
    // Do ovdje je transakcija već commit-ovana: izmjena je vidljiva vlasničkoj konekciji prije bilo kakve invalidacije.
    expect(calledWith).toEqual([]);
    expect((await row(id))!.title).toBe('Probni invalidacija nova');
    const state = await finalizeMutation(result, { db, actorId: ACTOR, successMessage: 'ok' }, invalidate);
    expect(state).toEqual({ ok: true, id, message: 'ok' });
    expect(calledWith).toHaveLength(1);
  });

  it('neuspjela validacija/mutacija NE poziva invalidaciju', async () => {
    const invalidate = vi.fn();
    const state = await finalizeMutation(await setPublication(db, ACTOR, 'ne-postoji', 'published'), { db, actorId: ACTOR, successMessage: 'ok' }, invalidate);
    expect(state).toMatchObject({ ok: false, message: expect.any(String) });
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('neuspjela invalidacija: izmjena ostaje sačuvana, korisnik dobija upozorenje, događaj ide u audit', async () => {
    const { id } = await mk({ title: 'Probni neuspjela invalidacija' });
    const result = await updateProperty(db, ACTOR, id, input({ title: 'Probni neuspjela invalidacija nova' }));
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const state = await finalizeMutation(result, { db, actorId: ACTOR, successMessage: 'Izmjene su sačuvane.' }, () => {
      throw new Error('updateTag nije dostupan');
    });
    err.mockRestore();
    expect(state).toEqual({ ok: true, id, message: 'Izmjene su sačuvane.', warning: CACHE_WARNING });
    expect((await row(id))!.title).toBe('Probni neuspjela invalidacija nova');
    expect((await auditOf(id)).map((a) => a.action)).toEqual(['property.created', 'property.updated', 'property.cache_invalidation_failed']);
  });
});

describe('audit', () => {
  it('svaka mutacija ima tačno jedan audit zapis sa akterom; bez naslova u updated, bez emailova/tokena', async () => {
    await owner`UPDATE property SET featured = false WHERE featured`; // granica 6 je globalna; raniji testovi su je popunili
    const { id } = await mk({ title: 'Probni audit' });
    await addImage(id);
    await updateProperty(db, ACTOR, id, input({ title: 'Probni audit', summary: 'Drugi sažetak oglasa.' }));
    await setAvailability(db, ACTOR, id, 'reserved');
    await setPublication(db, ACTOR, id, 'published');
    await setFeatured(db, ACTOR, id, true);
    await setFeatured(db, ACTOR, id, false);
    await setPublication(db, ACTOR, id, 'archived');
    const log = await auditOf(id);
    expect(log.map((a) => a.action)).toEqual([
      'property.created', 'property.updated', 'property.availability_changed', 'property.published', 'property.featured_changed', 'property.featured_changed', 'property.archived',
    ]);
    expect(log.every((a) => a.actor_id === ACTOR && a.entity === 'property' && a.entity_id === id)).toBe(true);
    expect(JSON.stringify(log.map((a) => a.details))).not.toMatch(/@|token|lozink/i);
    expect((log[1]!.details as { fields: string }).fields).toBe('summary');
  });

  it('neuspjele mutacije ne ostavljaju audit', async () => {
    const { id } = await mk({ title: 'Probni bez audita' });
    const n = async () => (await auditOf(id)).length;
    const before = await n();
    await setPublication(db, ACTOR, id, 'published'); // gate
    await setPublication(db, ACTOR, id, 'archived'); // prelaz
    await setFeatured(db, ACTOR, id, true); // nije objavljen
    await deleteDraft(db, ACTOR, 'ne-postoji');
    expect(await n()).toBe(before);
  });
});

describe('lista, pretraga, filteri, paginacija', () => {
  it('pretraga, filteri i paginacija; specijalni znakovi se escape-uju', async () => {
    for (let i = 0; i < PAGE_SIZE + 5; i++) await mk({ title: `Probni lista ${String(i).padStart(2, '0')}`, city: i % 2 ? 'budva' : 'tivat', transaction: i % 5 === 0 ? 'rent' : 'sale' });
    await mk({ title: 'Probni 100% sigurno', reference: 'AC-LISTA-1' });
    const all = await listAdminProperties(db, { q: 'Probni lista' });
    expect(all.total).toBe(PAGE_SIZE + 5);
    expect(all.rows).toHaveLength(PAGE_SIZE);
    expect(all.pages).toBe(2);
    const p2 = await listAdminProperties(db, { q: 'Probni lista', page: 2 });
    expect(p2.rows).toHaveLength(5);
    expect(new Set([...all.rows, ...p2.rows].map((r) => r.id)).size).toBe(PAGE_SIZE + 5);
    expect((await listAdminProperties(db, { q: 'Probni lista', transaction: 'rent' })).total).toBe(5);
    expect((await listAdminProperties(db, { q: 'ac-lista-1' })).total).toBe(1); // šifra, bez obzira na slovo
    expect((await listAdminProperties(db, { q: '100%' })).total).toBe(1); // % nije džoker
    expect((await listAdminProperties(db, { q: '%' })).total).toBe(1);
    expect((await listAdminProperties(db, { q: '_' })).total).toBe(0);
    expect((await listAdminProperties(db, { q: 'Probni lista', publication: 'published' })).total).toBe(0);
    expect((await listAdminProperties(db, { q: 'Probni lista', page: 99 })).rows).toEqual([]);
    expect((await listAdminProperties(db, { q: 'Probni lista', page: -5 })).page).toBe(1);
  });

  it('getAdminProperty vraća razloge zaključane objave', async () => {
    const { id } = await mk({ title: 'Probni detalj' });
    const d = await getAdminProperty(db, id);
    expect(d!.imageCount).toBe(0);
    expect(d!.blockers.join(' ')).toMatch(/fotografij/i);
    await addImage(id);
    expect((await getAdminProperty(db, id))!.blockers).toEqual([]);
    expect(await getAdminProperty(db, 'ne-postoji')).toBeNull();
  });
});
