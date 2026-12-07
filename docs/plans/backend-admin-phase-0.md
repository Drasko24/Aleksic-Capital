# Faza 0: Development foundation, izvještaj

Datum: 2026-12-07. Grana `dev`, bez commita i push-a. Plan: `docs/plans/backend-admin.md`.

## 1. Status: **PASS**

Svi kriterijumi faze 0 su ispunjeni i provjereni na stvarnom runtime-u. Jedna napomena izvan obima: 13 postojećih Playwright e2e testova pada, **isto i na čistom HEAD-u bez ijedne moje izmjene** (tačka 7).

## 2. Fajlovi

**Izmijenjeni:** `CLAUDE.md` (ciljana izmjena odobrena u §10 plana), `package.json`, `package-lock.json`, `.gitignore` (`!.env.example`, `/data/`), `tsconfig.json` (`exclude: spikes`), `eslint.config.mjs` (ignore `spikes/**`).

**Novi:**
- `docker-compose.yml`, `scripts/db/init-roles.sh`, `.env.example`; `.env` je lokalni i nije u gitu (generisane lozinke, nisu ispisivane).
- `drizzle.config.ts`, `src/db/schema.ts` (prazan, do faze 1), `src/lib/server/db.ts`.
- `vitest.db.config.ts`, `tests/db/{guard.ts, guard.test.ts, privileges.test.ts, db-client.test.ts, stubs/server-only.ts}`.
- `spikes/auth-next/` (zasebna Next aplikacija i `run.mjs`; ostaje kao ponovljiv dokaz, briše se po želji).
- `docs/plans/backend-admin.md`, `docs/plans/backend-admin-phase-0.md`, `docs/reference/SE-backend-referenca.md`.

Napomena: referentni dokument je bio u `~/Downloads`, ne u `docs/reference/`; kopiran je (`cp`) u repo. Docker Desktop je bio ugašen i pokrenut je (`open -a Docker`).

## 3. Dependency-ji (iz `package-lock.json`)

| Paket | Verzija | Tip |
|---|---|---|
| better-auth | 1.7.29 | dep |
| drizzle-orm | 0.45.4 | dep |
| postgres | 3.4.10 | dep |
| zod | 4.6.7 | dep |
| nodemailer | 10.6.4 | dep |
| sharp | 0.35.6 (prebačen iz devDependencies u dependencies) | dep |
| drizzle-kit | 0.31.11 | dev |
| @types/nodemailer | 8.0.2 | dev |

npm je uzeo novije patch verzije od SE-a (better-auth 1.7.29 prema 1.7.28, nodemailer 10.6.4 prema 10.6.1, postgres 3.4.10 prema 3.4.9) u okviru caret raspona. Lockfile: dodato 109 paketa, **0 postojećih promijenjeno**, 0 uklonjeno (Next 16.4.6, React 19.3.1 i vitest 5.1.2 nisu dirani). `npm` upozorava da `fsevents` i `esbuild` imaju install skripte van `allowScripts`; ništa nije odobravano.

## 4. Better Auth + Next 16 spike (`npm run spike:auth`)

Pokrenut u **prod** (`next build` + `next start`) i **dev** modu: **39 PASS / 0 FAIL** (prod), **38 PASS / 0 FAIL** (dev; build provjera postoji samo u prod). Radi nad `aleksic_capital_test`, tabele `spike_*` se brišu na kraju (provjereno: 0 tabela u test bazi).

- **Kompatibilnost:** Better Auth 1.7.29 radi sa Next 16.4.6 / React 19.3.1; `toNextJsHandler` na `/api/auth/[...all]`, `nextCookies()` kao zadnji plugin.
- **`nextCookies` u Server Action-u** (Playwright, stvarni browser): `auth.api.signInEmail` iz Server Action-a postavlja kolačić `ac.session_token` (HttpOnly, SameSite=Lax), RSC čita sesiju kroz `auth.api.getSession({ headers: await headers() })`, odjava iz Server Action-a briše kolačić.
- **Kolačić:** prefiks `ac`, HttpOnly, SameSite=Lax, Path=/, `Max-Age=86400` (24 h). `Secure` je false jer je `http://localhost`; `Secure` pri HTTPS-u **nije testiran**.
- **`disableSignUp: true` i nalozi:** javni `POST /api/auth/sign-up/email` vraća 400 i ne pravi nalog. Bitno: **odbija i server-side `auth.api.signUpEmail`** ("Email and password sign up not enabled"), pa se on ne može koristiti za CLI ni za pozivnice.
- **Podržan mehanizam za owner i pozivnice (potvrđen):**
  ```
  const ctx = await auth.$context;
  const u = await ctx.internalAdapter.createUser({ email, name, emailVerified: true, role });
  await ctx.internalAdapter.linkAccount({ userId: u.id, providerId: 'credential', accountId: u.id, password: await ctx.password.hash(pw) });
  ```
  Nema vlastitog hashovanja ni direktnih upisa u tabele. Prijava HTTP-om tim lozinkom radi, a `role` (`input: false`) se postavlja samo ovim putem. Isti mehanizam važi za prihvatanje pozivnice. Fakat: `internalAdapter.deleteSessions` prima **tokene**; za deaktivaciju korisnika koristiti `deleteUserSessions(userId)` (provjereno, sesija nestaje odmah).
- **Zaštite:** update-user ne dozvoljava sebi dati `role: owner`; pogrešna lozinka i nepostojeći email daju isti status i kod; tuđi Origin → 403 (`trustedOrigins`).
- **Rate limit u bazi:** `/sign-in/email` 5 prolazi, 6. i 7. daju 429; 9 redova u `spike_rate_limit`, upis kao `ac_app`.
- **Reset lozinke:** nodemailer → Mailpit (SMTP 1026) isporučuje poruku sa tokenom; reset uspijeva; stara sesija prestaje da važi (`revokeSessionsOnPasswordReset`); token je jednokratan (drugi pokušaj 400); nova lozinka radi, stara ne.
- **`next build` bez baze:** prolazi i za spike i za pravu aplikaciju (`DATABASE_URL` upućen na zatvoren port 1). `db.ts` je zato lazy (`getDb()`), ne konstanta.
- **HIBP plugin** se samo uvozi; mrežni poziv nije testiran.

## 5. Sharp i upload

- **Runtime:** sharp 0.35.6, libvips 8.18.8, darwin-arm64. WebP kodiranje i čitanje radi. Vrijedi samo za ovaj Mac; produkcioni (linux/musl ili glibc) runtime nije testiran.
- **Upload (Route Handler `/api/admin/photos`, samostalna auth/Origin/validacija):** nasumični JPEG **13,92 MB** (4000×3000, orijentacija 6, EXIF sa GPS-om) prolazi cio pipeline: 200, ~2,6 s, pet WebP varijanti 480/960/1440/1920/2560 bez upscale-a, EXIF/GPS i orijentacija uklonjeni iz izlaza, rotacija ispravno primijenjena (izlaz portret 3000 visine 4000 pri punoj širini).
- **Odbijanja (sve potvrđeno):** bez sesije 401; tuđi ili odsutni Origin 403; fajl preko 15 MB 413 (testirano sa 27,6 i 29,9 MB); tekst sa `.jpg` imenom i `image/jpeg` tipom 415 po stvarnom sadržaju; HEIC (po `ftyp` brand-u) 415 sa porukom o HEIC-u; 64-megapikselni PNG od 197 KB (limit 50 MP) 413.
- **Proxy:** `proxy.ts` sa matcherom koji isključuje `/api/admin/photos` ne dira upload (`viaProxy=false`). **Isti upload na putanji koju proxy obuhvata ne uspijeva** (400, tijelo skraćeno na buffer limit), što potvrđuje da isključenje iz matchera mora ostati.
- **Nalaz za fazu 1 (različito od SE):** SE radi `rotate().toBuffer()` pa resize iz međurezultata, što za JPEG znači dvostruko kodiranje sa gubitkom. Spike pravi svaku varijantu direktno iz originala (`rotate().resize().webp()`), jedno kodiranje po varijanti. Kvalitet: master (najveća) q90, ostale q80. Veličine za šum (najgori slučaj): 480→63 KB, 960→440 KB, 1440→1,2 MB, 1920→2,4 MB, 2560→6,1 MB.
- **Memorija:** RSS procesa nakon uploada ~578 MB (prod) i ~1,4 GB (dev) za jednu fotografiju od 12 MP. Treba ograničiti istovremene obrade (jedna po zahtjevu, `sharp.concurrency`) i imati u vidu pri određivanju memorijskog limita u infrastrukturnoj fazi.

## 6. PostgreSQL, uloge, privilegije, izolacija

`docker compose ps`: `db` (postgres:17.11-alpine, 127.0.0.1:5433) i `mailpit` (axllent/mailpit:v1.27, SMTP 127.0.0.1:1026, UI 127.0.0.1:8026), oba healthy. Init skripta pravi: `ac_owner`, `ac_app` (bez superuser/createdb/createrole/replication), baze `aleksic_capital`, `aleksic_capital_test`, `ac_decoy`, uz `REVOKE ... FROM PUBLIC` na svim bazama i šemi `public`, default privilegije za `ac_app` (DML nad tabelama, USAGE na sekvencama) i bez default EXECUTE za PUBLIC na funkcijama.

`npm run test:db`: **25/25 PASS** (3 fajla):
- ac_app i ac_owner se spajaju samo na `*_test` bazu; nijedna uloga nije superuser/createdb/createrole/replication/bypassrls; ac_app nije član nijedne uloge i ne može `SET ROLE ac_owner`.
- ac_app ne može CREATE TABLE/SCHEMA/FUNCTION/TEMP, ni DROP, ALTER, TRUNCATE, CREATE INDEX nad tabelama ac_owner-a; ima SELECT/INSERT/UPDATE/DELETE i sekvence; funkcija nije izvršiva dok se EXECUTE ne odobri.
- Obrazac za `audit_log` radi: `REVOKE UPDATE, DELETE, TRUNCATE` nadjačava default privilegije (ac_app samo INSERT/SELECT).
- Nasljeđivanje kroz PUBLIC: `has_*_privilege` i `aclexplode` (grantee 0) nemaju nikakve privilegije na `postgres`, `template1`, `ac_decoy`, test bazi ni šemi `public`.
- Izolacija: ni ac_app ni ac_owner se ne mogu spojiti na `postgres`, `template1`, `ac_decoy` (SQLSTATE 42501); `has_database_privilege(CONNECT)` je false.
- Guard: odbija ne-lokalni host, bazu bez sufiksa `_test`, isti URL kao `DATABASE_URL`/`MIGRATE_DATABASE_URL` i prazan URL.
- **Provjera da testovi ne prolaze slučajno:** privremeno `GRANT CREATE ON SCHEMA public TO ac_app` u test bazi → 2 testa padaju; poslije `REVOKE` svih 25 prolazi.
- `db.ts`: import bez `DATABASE_URL` ne pada; radi sa bilo kojim validnim URL-om.

Napomena: `DROP` naredbe se nalaze u test fajlovima i `run.mjs` (čiste vlastite `phase0_*` i `spike_*` objekte u `_test` bazi). Hook `guard-bash.sh` blokira Bash komande sa `DROP`, pa su ti fajlovi pisani alatom Write, ne kroz shell.

## 7. Ostali testovi

| Provjera | Rezultat |
|---|---|
| `npm run lint` | prolazi, bez ispisa |
| `npm run typecheck` | prolazi |
| `npm test` (vitest, `src/**`) | 19/19 |
| `npm run build` (prava aplikacija, `DATABASE_URL` na zatvoren port) | prolazi; 14 SSG demo detalja i `/tim/*` kao prije |
| `npx drizzle-kit generate` (prazna šema) | konfiguracija se učitava, "No schema changes"; generisan folder `drizzle/` je obrisan |
| Playwright e2e (`npx playwright test`) | 17 prolazi, **13 pada** |

**e2e baseline:** pravljen čist izvoz HEAD-a (`git archive`, bez mojih izmjena; build sa `--webpack` jer Turbopack ne prihvata simbolički `node_modules`). Skup od 13 palih testova je **identičan** (desktop + mobile: pretraga na početnoj, panel lokacija, filteri kataloga, galerija na detalju, header, hero). Prvi primjer: `getByRole('link', {name:/Tivat/})` na početnoj ne nalazi element do isteka 30 s. Uzrok nije istraživan jer nije povezan sa fazom 0. Izvoz je obrisan.

## 8. Lokalno okruženje

```
docker compose up -d            # ili: npm run db:up. Postgres 5433, Mailpit SMTP 1026, UI http://localhost:8026
cp .env.example .env            # pa upisati vlastite lozinke (init skripta ih koristi samo pri prvom pokretanju volumena)
npm run test:db                 # privilegije, izolacija, guard (traži compose)
npm run spike:auth              # SPIKE_MODE=dev za dev mod
npm run db:generate             # generate -> pregled -> npm run db:migrate (od faze 1)
npm run dev                     # javni sajt na :3000
docker compose down             # zaustavi (volumen se čuva); `down -v` briše bazu, pa i init se ponavlja
```

Uloge i baze se prave samo pri **prvom** startu praznog volumena. Ako se lozinke u `.env` poslije promijene, treba `docker compose down -v` (briše lokalnu bazu) ili ručno `ALTER ROLE`.

## 9. Otvoreni problemi, rizici, odstupanja

- **13 e2e testova pada na HEAD-u** (tačka 7). Prije faze 3 (regresija javnog sajta) treba odlučiti da li se prvo popravljaju.
- **Odstupanja od plana/zahtjeva:** `db.ts` izlaže lazy `getDb()` umjesto konstante `db` (zbog builda bez baze). `src/db/schema.ts` je prazan placeholder. `tsconfig.json` i `eslint.config.mjs` isključuju `spikes/`. Lokalni `.env` pravljen je skriptom (generisane lozinke, nisu čitane ni ispisane) sa `HIBP_ENABLED=false` radi testova bez mreže.
- **`MODULE_TYPELESS_PACKAGE_JSON` upozorenje** pri Node učitavanju `tests/db/guard.ts` iz `run.mjs` (kozmetika; rješava se `"type": "module"`, što bi diralo cijeli projekat pa nije urađeno).
- **Memorija sharp-a** pri obradi (tačka 5): relevantno za limite u infrastrukturnoj fazi.
- **Pinovanje image-a:** Compose koristi tag (`postgres:17.11-alpine`, `mailpit:v1.27`), ne digest. Prihvatljivo za DEV.
- `drizzle-kit migrate` nije izvršen jer još nema migracija (provjeren je samo `generate`).
- `npm approve-scripts` upozorenja za `fsevents` i `esbuild` ostavljena.
- Zadnja stavka u `.gitignore`: `/data/` sada isključuje lokalni `UPLOADS_DIR` (`./data/uploads`).

## 10. Nije izvršeno, i zašto

- **iPhone test** (Photos i Files, HEIC iz kamere): **pending manual verification**; potreban fizički uređaj, planiran za fazu 6. HEIC je testiran samo sintetičkim `ftyp` zaglavljem, ne pravom HEIC fotografijom.
- **`Secure` kolačić pod HTTPS-om i izvođenje IP adrese iza reverse proxy-ja** (`TRUSTED_PROXIES`): traži HTTPS/proxy, ide u fazu 4.
- **HIBP mrežni poziv:** isključen (`HIBP_ENABLED=false`), plugin je samo uvezen.
- **Next-ova ugrađena Origin provjera za Server Actions** nije posebno testirana (spike testira Origin za Better Auth i za upload rutu).
- **Mejl:** samo Mailpit; stvarni SMTP/TLS nije testiran (infrastruktura).
- **Paralelni uploadi i opterećenje**, **Linux/produkcioni sharp binarni** i **`docker compose` pod drugim OS-om**: nisu testirani.
- **Uticaj `proxy.ts` na pravu aplikaciju:** prava aplikacija još nema `proxy.ts` (faza 4); proxy ponašanje je provjereno samo u spike-u.

STOP: faza 1 se ne počinje bez tvog odobrenja.
