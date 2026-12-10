# Faza 2: seed i repozitorij, izvještaj

## Prije faze (po stavkama)
1. `scripts/migrate.mjs` (drizzle-orm migrator, `MIGRATE_DATABASE_URL`, exit 1 na svaku grešku, ispisuje broj primijenjenih i ukupno u journalu). `npm run db:migrate` ga zaista koristi; to je ispravljeno u commitu `adff046`, jer je prvi commit (`e322622`) greškom ostao bez izmjene `package.json`. `drizzle-kit` ostaje samo za `generate`. Test (`tests/db/migrate-script.test.ts`, baza `_test`): migracija sa valjanim `CREATE TABLE` pa neispravnim `ALTER` daje exit != 0, journal ima isti broj redova i tabela iz prvog dijela ne postoji (jedna transakcija). Ostala dva testa: 0 novih migracija, i exit 1 bez URL-a.
2. Plan: `/media` bez provjere statusa je **ZATVORENO** (§2.5, §14).
3. Plan: dokaz „build bez baze“ sa zaustavljenim db kontejnerom ili nedostupnim hostom (§8, faza 3).
Stavke 2 i 3 su u jednom commitu (`3752fc2`), ne u dva.

## Isporučeno
- `src/lib/properties/list-repository.ts`: `createListRepository(load)` sa filtriranjem, sortiranjem i straničenjem (JS, §2.1). Fixture repozitorij (`src/data/repository.ts`) sada koristi isti kod, pa se ponašanje ne razilazi.
- `src/data/property-mapper.ts`: red iz baze → `Property` (cente u eure uz odbijanje ne-cijelih iznosa, `nearby` kroz zod, izostavljeni `null` ključevi, `publishedAt` kao `YYYY-MM-DD`, fotografije po `position`).
- `src/data/public-queries.ts`: javni query layer. `publication = 'published'` je u jedinoj funkciji koja gradi uslov, pa je ne može zaobići nijedan upit.
- `src/data/db-repository.ts`: `createDbPropertyRepository(db, { includeDemo })` i `dbPropertyRepository`. Stranice ga još **ne koriste** (faza 3).
- `src/data/seed-demo.ts` + `scripts/seed-demo.ts` (`npm run db:seed`): fotografije idu kroz `processImage` + `saveVariants`, pa baza (u transakciji). Postojeći oglas (po `id` ili `slug`) se preskače u cjelini. Pri grešci se upisani fajlovi brišu.
- `tsx` je dodan kao devDependency (već je bio tranzitivno kroz drizzle-kit).

## Provjere koje su stvarno izvršene
Pun izlaz je u `docs/plans/raw/phase-2-*.txt`.
- `tsc --noEmit` i `eslint .`: čisto.
- `vitest run` (unit): 24 testa prolaze (uklj. 5 novih za mapper).
- `vitest run --config vitest.db.config.ts`: 10 fajlova, 67 testova prolaze (baza `aleksic_capital_test`).
  - `seed.test.ts`: prvi seed; drugi seed daje identične redove i isti broj fajlova; admin izmjene (naslov, status, obrisana fotografija) ostaju; zauzet slug se preskače bez fajlova; greška usred oglasa ne ostavlja ni red ni fajl.
  - `repository-contract.test.ts`: svih 14 demo oglasa `toStrictEqual` između fixture-a i baze (uklj. `publishedAt`, `availableFrom`, izostavljena polja, JSON round-trip), `list` za 3 opsega × 15 kombinacija filtera/sortiranja/strana, featured, latest, byIds (redosljed), related, brojači. Draft i archived se ne pojavljuju ni u jednoj metodi; `includeDemo=false` skriva demo.
  - Test sam sebe provjerava: filteri daju različite brojeve rezultata, a namjerno pokvaren mapper (`publishedAt` kao puni ISO) obara 5 testova.
- `npm run db:seed` na DEV bazi dva puta: „dodato 14, preskočeno 0“, pa „dodato 0, preskočeno 14“; 228 fajlova u `data/uploads` (gitignorisano).
- `next build`: prolazi. To **nije** dokaz builda bez baze (vidi ograničenja).
- Playwright `--reporter=line`, jednom: 30 prošlo (desktop i mobile projekat). Stranice još čitaju fixture-e, pa ovo potvrđuje samo da refaktor repozitorija nije ništa pokvario.

## Ograničenja i napomene
- **`src` fotografije iz baze je `/media/<storage_key>` bez varijante i ekstenzije.** Loader (faza 3) dodaje `-<w>.webp`. Varijante veće od izvorne širine ne postoje (bez upscale-a), a u bazi je samo izvorna širina, pa loader mora izabrati najbližu postojeću iz `IMAGE_WIDTHS` ≤ širina. Contract test zato `src` provjerava regexom, a ne jednakošću.
- Tie-break kod „najnovije“ je redosljed ulaza. Baza vraća `ORDER BY id`, što za demo ID-jeve odgovara redosljedu fixture-a; za buduće UUID-ove je stabilan, ali proizvoljan među oglasima sa istim datumom.
- `agency.demoMode` kod baze zamjenjuje opcija `includeDemo`; `dbPropertyRepository` je veže na `agency.demoMode`.
- Contract test poredi sa `createListRepository(() => demoProperties)`, ne sa `propertyRepository`, da `demoMode` ne utiče na rezultat.
- Seed ponovo enkodira izvorne WebP fajlove (lossy), pa su demo varijante jedna generacija ispod originala u `public/`.
- Svaki poziv repozitorija učitava sve objavljene oglase sa slikama. Do faze 3 nema keša; `getBySlug`, `listByIds` i `listSlugs` imaju ciljane upite.
- Seed je `scripts/seed-demo.ts` (ne `.mjs` kao u §3), jer uvozi TS fixture-e; pokreće se kroz `tsx` sa `--conditions=react-server` (zbog `server-only`).
- Nije testirano: serviranje seedovanih fotografija kroz Next server (`/media/...` curl), nego samo mapper i handler odvojeno (faza 1).

## Stanje
Faza 2 je završena i STOP. Faza 3 nije započeta.
