# Faza 3: javni frontend i keš, izvještaj

## Isporučeno
- **Javne stranice čitaju bazu** kroz `propertyRepository` (`src/data/repository.ts` → `cached-repository.ts`). Fixture repozitorij je ostao samo kao izvor seed-a i referenca za contract test.
- **`getPublishedIndex()`** (`unstable_cache`, tag `catalog`): lagan indeks (`PropertyIndexEntry`: sažetak + amenities/furnishing/floor/featured, naslovna fotografija i broj fotografija; bez opisa i galerije). Lista, filteri, početna, povezani oglasi, `/api/nekretnine` i sitemap rade nad njim (`createListRepository`, zajednički JS).
- **Detalj**: zaseban upit po slugu, `unstable_cache` sa tagom `property:<slug>`. Slug se prvo provjeri u indeksu, pa se keš ne puni nepostojećim slugovima.
- **Invalidacija**: `src/lib/server/cache-tags.ts` (`CATALOG_TAG`, `propertyTag`, `invalidateProperties`, `revalidateTag(tag, { expire: 0 })`). Server Actions sa `updateTag` dolaze u fazi 5; nijedna mutacija još ne postoji.
- **Build bez baze**: `generateStaticParams` detalja vraća `[]`, početna i `sitemap.xml` su `force-dynamic`.
- **Loader** (`src/lib/media.ts`, `images.loaderFile`): mapper upisuje `?mw=<najveća postojeća varijanta>`; loader bira najmanju postojeću širinu ≥ tražene, ograničenu sa `mw`. `IMAGE_WIDTHS` i `variantWidths()` su jedini izvor i za obradu (`images.ts`) i za loader. Statičke fotografije (`/images/...?v=`) i dalje idu kroz Next optimizer.
- **Test helper** `POST /api/test-helpers/invalidate`: 404 osim kad je proces pokrenut sa `AC_TEST_HELPERS=1` i `AC_TEST_TOKEN` (poređenje `timingSafeEqual`). Postoji samo da test može izazvati istu invalidaciju kao buduće mutacije.

## Zahtjevi po stavkama
0. **Baseline** na fixture-ima: `docs/plans/raw/phase-3-before/` (početna, /prodaja, /izdavanje, detalj prodaje, detalj izdavanja, /sacuvano; 390 i 1440; sa dva sačuvana oglasa).
1. **Loader**: testovi u `src/lib/media.test.ts` (original 1200 px → za 640/1080/1920 samo 960; brute-force za 15 izvornih × 14 traženih širina: nikad nepostojeća varijanta). **Original uži od 480 px**: `variantWidths(w)` vraća `[w]` (jedna varijanta u izvornoj širini, bez upscale-a); `mw = w`, loader uvijek vraća tu varijantu. Pokriveno `media.test.ts` i `tests/server/images.test.ts` (obrada daje tačno `variantWidths` za 100/479/480/481/959/960/1200).
2. **Build bez baze**: `docker compose stop db` (potvrđeno: samo mailpit radi), `next build` exit 0, bez ijednog pominjanja konekcije/postgresa u izlazu (`raw/phase-3-build-no-db.txt`). Zatim db start, `next start`: stranice rade (200 za `/`, `/prodaja`, `/izdavanje`, detalj, sitemap, API).
3. **/media kroz `next start`** (curl, `raw/phase-3-media-curl.txt`, i `tests/server/public-http.test.ts`): seedovana fotografija 200 + `image/webp` + `public, max-age=31536000, immutable`; nepostojeći ključ i nepostojeća širina 404; traversal (`../`, `%2e%2e`, `%2F`) 404 bez sadržaja fajla. Nijedan nije vratio 400, svi 404.
4. **Izolacija** (`public-http.test.ts`): draft i archived su 404 na detalju i odsutni iz kataloga, početne, sitemapa i API-ja; sold i rented detalj 200 i u sitemapu (kao prije), a van lista.
5. **Keš** (`public-http.test.ts`, stvaran `next start` nad `*_test` bazom): novi oglas, izmjena naslova i arhiviranje. Prije invalidacije server vraća staro (dokaz da keš radi), prvi javni zahtjev poslije vraća novo za detalj, `/prodaja`, `/`, `/api/nekretnine` i `/sitemap.xml`. **Veličina indeksa za 500 oglasa: 391 KiB** (≈802 B po oglasu), a puni oglasi bi bili 957 KiB (`raw/phase-3-index-size.txt`, `src/data/index-size.test.ts`; granica u testu 2 MB). Ograničenje: 2 MB je moja pretpostavka o limitu Data Cache unosa, a ne izmjereno u Next-u; indeks je 5× ispod nje.
6. **Poslije** (`raw/phase-3-after/`): isti snimci, isti server kod, baza umjesto fixture-a.

## Razlike prije/poslije
- Raspored, tekst, broj elemenata, linkova, slika i visina stranice: **identični** na svih 12 snimaka (`summary.json`).
- Izvan fotografija: **0 pikselâ razlike** na svih 12 (`raw/phase-3-pixeldiff.txt`, prag 12/255 po kanalu, `<img>` pravougaonici isključeni).
- Jedina razlika u DOM-u: na stranicama detalja u `<body>` je jedan `<script>` manje (21 → 20; Next-ov inline payload), nevidljivo. Utvrđeno poređenjem tagova sa baseline buildom iz `HEAD`.
- Razlike u fotografijama su očekivane (demo varijante su sada WebP iz baze, jedna generacija lossy ispod `public/`).

## Provjere koje su stvarno izvršene
- `eslint .` i `tsc --noEmit`: 0 grešaka (`raw/phase-3-static.txt`).
- `vitest run`: 36/36 (`raw/phase-3-unit.txt`).
- `vitest --config vitest.db.config.ts`: 78/78, uključujući 10 testova `public-http.test.ts` (`raw/phase-3-test-db.txt`).
- Playwright (desktop 1440 + mobile 390): 30/30 nad buildom napravljenim bez baze (`raw/phase-3-playwright.txt`).
- Vizuelno pregledani: `after/prodaja-1440.png`, `after/detalj-prodaja-390.png`.

## Odstupanja i napomene
- **Data Cache je na disku (`.next/cache/fetch-cache`) i preživljava restart**, a ključ ne sadrži bazu. Isti `.next` sa drugom `DATABASE_URL` vidi tuđi keš. `public-http.test.ts` ga briše prije i poslije sebe. Vrijedi imati na umu kod deploymenta (van obima).
- **Neobjašnjen jednokratni pad**: u jednom razdoblju testiranja je detalj sold oglasa vraćao 404 (rented 200, indeks i sitemap su ga imali). Nije se ponovio poslije čistog rebuild-a (ukupno 5 uzastopnih prolaza). Uzrok nisam potvrdio; sumnja je stari unos u disk kešu ili ostatak prethodnog procesa. Ako se ponovi, istražiti prije faze 5.
- Moji probni redovi (`dbgx-*`) su jednom ostali u test bazi i srušili dva contract testa; obrisani, testovi zeleni.
- Contract test sada očekuje `src` oblika `/media/<ključ>?mw=<480..2560>`.
- Pomoćne skripte `scripts/phase3-screenshots.mjs` i `phase3-pixeldiff.mjs` su alat za regresiju, ne dio aplikacije.
- Nije testirano: Server Actions sa `updateTag` (faza 5), `revalidateTag` iz upload handlera (faza 6), `Cache-Control` za admin stranice (faza 4+).
- Playwright je pokrenut jednom, na kraju.

## Stanje
Faza 3 je završena i STOP. Faza 4 nije započeta.
