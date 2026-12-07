# Faza 1: DB šema i image foundation, izvještaj

Grana `backend`. Pun izlaz provjera je u `docs/plans/raw/phase-1-*.txt`.

## Popravka migracije (commit `fix(db)`)
- **Uzrok:** `0001_constraints_and_audit` je počinjao sa `ALTER TABLE ... ALTER CONSTRAINT ... DEFERRABLE` nad UNIQUE ograničenjem. PostgreSQL to dozvoljava samo za strane ključeve. Migrator radi sve u jednoj transakciji, pa se vraćao i `0000_init`. `drizzle-kit migrate` je tu grešku gutao: pravio je tabelu `__drizzle_migrations`, prijavljivao uspjeh i nije primijenio ništa. Direktan poziv `drizzle-orm` migratora je pokazao pravu grešku.
- **Isključeno:** journal je ispravan (2 entry-ja, oba .sql postoje), `out` i migrations folder su ista putanja (`./drizzle`; `scripts/migrate.mjs` ne postoji, migrira se kroz `drizzle-kit migrate`), a konekcija ide na očekivanu bazu kao `ac_owner`.
- **Popravka:** migracije su regenerisane (`drizzle-kit generate`, pa `generate --custom --name constraints_and_audit`). Baze su bile prazne, pa zamjena nije diralala ništa primijenjeno. Custom SQL sada radi `DROP CONSTRAINT` + `ADD CONSTRAINT ... UNIQUE ... DEFERRABLE INITIALLY DEFERRED`. Ostatak 0001 je nepromijenjen. Journal nije ručno uređivan.
- **Dokaz** (`phase-1-migrate-test.txt`, `phase-1-migrate-dev.txt`): od nule na `aleksic_capital_test` i na dev bazi `__drizzle_migrations` ima 2 reda (= 2 entry-ja), svih 9 tabela je u `public`, a drugo pokretanje ne mijenja ništa. Na dev bazi je migrirano preko `npm run db:migrate`, na test bazi preko `drizzle-orm` migratora (jer skript čita `MIGRATE_DATABASE_URL`, tj. dev).

## Isporučeno
- `src/lib/server/images.ts`: provjera stvarnog formata iz sadržaja (JPEG/PNG/WebP), HEIC odbijen porukom, 15 MB i 64 MP limit, jedno dekodiranje (`rotate()` → raw bez metapodataka), WebP varijante 480/960/1440/1920/2560 bez upscale-a (manja slika dobija izvornu širinu), `sharp.concurrency(1)` i `cache(false)`, limiter (1 aktivna obrada, red 4, pun red baca `QueueFullError` za HTTP 503).
- `src/lib/server/storage.ts`: ključ `properties/<id>/<uuid>`, varijante `<key>-<w>.webp`, upis sa tmp+rename i rollback-om, brisanje varijanti, zaštita od traversala (regex + provjera da je putanja unutar `UPLOADS_DIR`).
- `src/app/media/[...path]/route.ts`: javno služi samo `<key>-<w>.webp`, `immutable` keš, `nosniff`, 404 za sve ostalo.
- Testovi: `tests/db/schema.test.ts`, `tests/server/images.test.ts`, `media.test.ts`, `memory.test.ts`. `vitest.db.config.ts` sada uključuje i `tests/server`.

## Provjere koje su stvarno izvršene
| Provjera | Rezultat |
|---|---|
| `npm run test:db` (test baza, 6 fajlova) | 47/47 prošlo |
| `npx vitest run` (postojeći unit) | 19/19 prošlo |
| `npx tsc --noEmit` | exit 0 |
| `npm run lint` | bez grešaka |
| `next build` | prošao, `/media/[...path]` je dinamička ruta |

Pokriveno testovima: `ac_app` bez DDL; `audit_log` samo SELECT/INSERT (UPDATE/DELETE/TRUNCATE = 42501); `purge_audit_log` odbija < 90 dana, radi kao `ac_app`, nije izvršiva za PUBLIC; zamjena pozicija u transakciji prolazi, van nje duplikat pada (23505); CHECK ograničenja; CASCADE; format, veličina, dimenzije, EXIF orijentacija i uklanjanje EXIF-a, HEIC, korumpiran fajl, limit piksela, traversal, rollback upisa, limiter, `/media` handler.

## Mjerenje memorije (§15.B)
12 MP: RSS +66 MB, 461 ms. 48 MP: RSS +137 MB, 752 ms (vrh 733 MB uz visok početni RSS procesa). Fixture-i su glatke slike (fajl 0–1 MB), pa ovo mjeri dekodiranje i enkodiranje po dimenzijama, ne ponašanje na stvarnim fotografijama. Uvećanje od ~137 MB odgovara raw baferu (48 MP × 3 kanala). Nije utvrđen značajan problem, pa odobreni pristup ostaje.

## Ograničenja i napomene
- **`--reporter=line` ne postoji u Vitest-u** (to je Playwright reporter); korišten je `dot`.
- **`drizzle-kit migrate` guta greške** transakcije. Preporuka za fazu 8: provjeravati broj redova u `__drizzle_migrations` poslije svake migracije. Nije mijenjano mimo obima.
- `next build` je pokrenut sa `env -u DATABASE_URL`, ali Next sam učitava `.env`, pa to nije dokaz builda bez baze. To je zadatak faze 3.
- Limiter i pipeline su testirani direktno, ne kroz HTTP (upload ruta je faza 6). Test pet paralelnih uploada iz §15.B pripada fazi 6.
- Rollback pri neuspjelom uploadu je testiran na nivou `saveVariants`; transakcioni tok baza+disk dolazi sa upload rutom.
- `/media` ne provjerava status objave: fotografije draft nekretnine su dostupne onome ko zna UUID ključ. Ključevi se ne mogu pogoditi, ali nisu autorizovani. Odlučiti u fazi 3/6 da li to ostaje.
- Putanja `UPLOADS_DIR` u `.env.example` je relativna (`./data/uploads`), a plan kaže apsolutna. Kod je razrješava prema `cwd`.
- Nije testirano na Next serveru u radu (curl na `/media/...`), samo pozivom handlera.

## Stanje
Faza 1 je završena i STOP. Faza 2 nije započeta.
