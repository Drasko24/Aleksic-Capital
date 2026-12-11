// Faza 2: contract test. Isti PropertyRepository ugovor nad fixture-ima i nad bazom (seed demo oglasa) mora dati
// iste rezultate, uključujući datume i izostavljena polja. Jedine dozvoljene razlike su `src` i `blurDataURL` fotografije.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '@/db/schema';
import { createDbPropertyRepository } from '@/data/db-repository';
import { demoProperties } from '@/data/fixtures/properties';
import { cityIds } from '@/data/locations';
import { seedDemo } from '@/data/seed-demo';
import { parseFilters } from '@/lib/properties/filters';
import { toIndexEntry } from '@/lib/properties/repository';
import { createListRepository } from '@/lib/properties/list-repository';
import type { Property, PropertySummary } from '@/lib/properties/types';
import { testUrls } from './guard';

const { app: appUrl, owner: ownerUrl } = testUrls();
const opts = { max: 2, connect_timeout: 5, onnotice: () => {} };
const appClient = postgres(appUrl, opts);
const owner = postgres(ownerUrl, opts);
const db = drizzle(appClient, { schema });
const uploads = mkdtempSync(path.join(tmpdir(), 'ac-contract-uploads-'));
process.env.UPLOADS_DIR = uploads;

const fixtures = createListRepository(() => demoProperties.map(toIndexEntry));
const fromDb = createDbPropertyRepository(() => db, { includeDemo: true });

const MEDIA_SRC = /^\/media\/properties\/demo-\d+\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\?mw=(480|640|960|1440|1920|2560)$/;
type WithImages = Pick<Property, 'images'>;
/** Izdvaja `src` (provjerava se posebno): fixture ima /images/...?v=, baza /media/<ključ>. */
function normalize<T extends Property | PropertySummary>(p: T): T {
  const strip = (i: { src: string; blurDataURL?: string }) => {
    expect(i.src).toMatch(MEDIA_SRC);
    // Blur placeholder postoji samo u bazi (nastaje pri obradi fotografije); fixture ga nema.
    expect(i.blurDataURL).toMatch(/^data:image\/webp;base64,/);
    const rest: Record<string, unknown> = { ...i, src: '#' };
    delete rest.blurDataURL;
    return rest as typeof i;
  };
  if ('images' in p) return { ...p, images: (p as WithImages).images.map(strip) } as T;
  const cover = (p as PropertySummary).cover;
  return { ...p, cover: cover ? strip(cover) : null };
}
const fixtureNormalize = <T extends Property | PropertySummary>(p: T): T => {
  if ('images' in p) return { ...p, images: (p as WithImages).images.map((i) => ({ ...i, src: '#' })) } as T;
  const cover = (p as PropertySummary).cover;
  return { ...p, cover: cover ? { ...cover, src: '#' } : null };
};

const filtersFor = (qs: string) => parseFilters(new URLSearchParams(qs), cityIds);

async function clean() {
  await owner`DELETE FROM property WHERE id LIKE 'demo-%' OR id LIKE 'p2test-%'`;
}

beforeAll(async () => {
  await clean();
  const r = await seedDemo(db);
  expect(r.inserted).toHaveLength(demoProperties.length);
}, 120_000);

afterAll(async () => {
  await clean();
  await appClient.end();
  await owner.end();
  rmSync(uploads, { recursive: true, force: true });
});

describe('contract: fixture vs baza', () => {
  it('getBySlug: svaki demo oglas je identičan (uklj. publishedAt, availableFrom, izostavljena polja)', async () => {
    for (const p of demoProperties) {
      const got = await fromDb.getBySlug(p.slug);
      expect(got, p.slug).not.toBeNull();
      expect(normalize(got!), p.slug).toStrictEqual(fixtureNormalize(p));
    }
  });

  it('dimenzije i alt fotografija iz pipeline-a odgovaraju provenance podacima', async () => {
    for (const p of demoProperties) {
      const got = (await fromDb.getBySlug(p.slug))!;
      expect(got.images.map(({ width, height, alt }) => ({ width, height, alt }))).toEqual(
        p.images.map(({ width, height, alt }) => ({ width, height, alt })),
      );
    }
  });

  it('javni datumi su stringovi (JSON round-trip ne mijenja oglas)', async () => {
    const got = (await fromDb.getBySlug(demoProperties[0]!.slug))!;
    expect(typeof got.publishedAt).toBe('string');
    expect(JSON.parse(JSON.stringify(got))).toStrictEqual(got);
    const rental = (await fromDb.getBySlug(demoProperties.find((p) => p.availableFrom)!.slug))!;
    expect(rental.availableFrom).toBe(demoProperties.find((p) => p.availableFrom)!.availableFrom);
  });

  it('listSlugs, listFilterIndex, countByCity, countByTransaction', async () => {
    expect((await fromDb.listSlugs()).sort()).toEqual((await fixtures.listSlugs()).sort());
    expect(await fromDb.listFilterIndex()).toStrictEqual(await fixtures.listFilterIndex());
    expect(await fromDb.countByCity()).toEqual(await fixtures.countByCity());
    expect(await fromDb.countByCity('rent')).toEqual(await fixtures.countByCity('rent'));
    expect(await fromDb.countByTransaction()).toEqual(await fixtures.countByTransaction());
  });

  const queries = [
    '',
    'sortiranje=cijena-rastuce',
    'sortiranje=cijena-opadajuce',
    'sortiranje=povrsina',
    'grad=budva',
    'grad=podgorica&naselje=Zabjelo',
    'vrsta=apartment&struktura=dvosoban',
    'cijenaOd=100000&cijenaDo=300000',
    'povrsinaOd=50',
    'pogodnosti=lift,parking',
    'namjestenost=namjesten',
    'spratOd=2&spratDo=5',
    'kupatila=2',
    'strana=2',
    'strana=99',
  ];

  for (const scope of ['all', 'sale', 'rent'] as const) {
    it(`list(${scope}) za sve kombinacije filtera/sortiranja`, async () => {
      for (const qs of queries) {
        const f = filtersFor(qs);
        const a = await fromDb.list(scope, f);
        const b = await fixtures.list(scope, f);
        expect({ ...a, items: a.items.map(normalize) }, `${scope}?${qs}`).toStrictEqual({
          ...b,
          items: b.items.map(fixtureNormalize),
        });
      }
    });
  }

  it('listFeatured, listLatest, listByIds (redosljed), listRelated', async () => {
    const n = (xs: PropertySummary[]) => xs.map(normalize);
    const f = (xs: PropertySummary[]) => xs.map(fixtureNormalize);
    expect(n(await fromDb.listFeatured(6))).toStrictEqual(f(await fixtures.listFeatured(6)));
    expect(n(await fromDb.listLatest(4, ['demo-01']))).toStrictEqual(f(await fixtures.listLatest(4, ['demo-01'])));
    const ids = ['demo-05', 'nepostojeci', 'demo-02', 'demo-09'];
    expect(n(await fromDb.listByIds(ids))).toStrictEqual(f(await fixtures.listByIds(ids)));
    expect(await fromDb.listByIds([])).toEqual([]);
    for (const p of demoProperties) {
      expect(n(await fromDb.listRelated(p, 3)), p.slug).toStrictEqual(f(await fixtures.listRelated(p, 3)));
    }
  });
});

describe('izolacija: draft i archived nisu javni', () => {
  const ids = { draft: 'p2test-draft', archived: 'p2test-archived', pub: 'p2test-pub' };
  const slug = (id: string) => `${id}-slug`;
  const insert = (id: string, publication: 'draft' | 'published' | 'archived', demo = false) =>
    owner`INSERT INTO property (id, slug, publication, published_at, featured, is_demo, transaction, kind, structure, title, summary, city, area)
          VALUES (${id}, ${slug(id)}, ${publication}, ${publication === 'draft' ? null : new Date('2027-01-01T00:00:00Z')},
                  ${publication === 'published'}, ${demo}, 'sale', 'apartment', 'studio', 't', 's', 'tivat', 30)`;

  beforeAll(async () => {
    await insert(ids.draft, 'draft');
    await insert(ids.archived, 'archived');
    await insert(ids.pub, 'published');
  });

  it('nijedna metoda ne vraća draft/archived; objavljeni novi oglas je vidljiv', async () => {
    expect(await fromDb.getBySlug(slug(ids.draft))).toBeNull();
    expect(await fromDb.getBySlug(slug(ids.archived))).toBeNull();
    expect((await fromDb.getBySlug(slug(ids.pub)))?.id).toBe(ids.pub);
    const slugs = await fromDb.listSlugs();
    expect(slugs).toContain(slug(ids.pub));
    expect(slugs).not.toContain(slug(ids.draft));
    expect(slugs).not.toContain(slug(ids.archived));

    const everywhere = [
      ...(await fromDb.list('all', filtersFor(''), 100)).items,
      ...(await fromDb.listFeatured(100)),
      ...(await fromDb.listLatest(100)),
      ...(await fromDb.listByIds(Object.values(ids))),
    ].map((s) => s.id);
    expect(everywhere).toContain(ids.pub);
    expect(everywhere).not.toContain(ids.draft);
    expect(everywhere).not.toContain(ids.archived);

    const total = (await fromDb.countByTransaction()).sale;
    expect(total).toBe((await fixtures.countByTransaction()).sale + 1);
    expect((await fromDb.listFilterIndex()).length).toBe((await fixtures.listFilterIndex()).length + 1);
  });

  it('includeDemo=false skriva is_demo oglase', async () => {
    const noDemo = createDbPropertyRepository(() => db, { includeDemo: false });
    expect(await noDemo.getBySlug(demoProperties[0]!.slug)).toBeNull();
    expect((await noDemo.listSlugs()).sort()).toEqual([slug(ids.pub)]);
  });
});
