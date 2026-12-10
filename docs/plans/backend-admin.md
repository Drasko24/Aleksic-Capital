# AleksicCapital: backend i admin panel, implementacioni plan (v2, odobren)

Primarni izvor konteksta za sve faze. Referenca: `docs/reference/SE-backend-referenca.md` (SportskaElegancija, samo za čitanje).
Obim: **samo DEV**. Produkcija (OVH, Postgres instanca, Docker mreže, Caddy, CI/CD, secrets, backup) je jedna buduća faza, bez razrade.
Oznake: **[KOD]** potvrđeno u AleksicCapital kodu, **[ODLUKA]** odobreno, **[PROVJERA]** treba potvrditi u fazi navedenoj uz stavku.

## 1. Potvrđeno stanje koda [KOD]

- Next 16.4.6, React 19.3.1, TypeScript strict, vitest 5 (`src/**/*.test.ts`), Playwright (`e2e/`). Sharp 0.35.6 je bio u devDependencies.
- `src/lib/properties/repository.ts` definiše interfejs `PropertyRepository`; `src/data/repository.ts` ga implementira nad fixture-ima i `isListed = available | reserved`. Sve stranice, `sitemap.ts` i `api/nekretnine/route.ts` zovu samo taj interfejs.
- Filtriranje, sortiranje i URL parametri (`lib/properties/filters.ts`, sa testovima) rade nad objektima `Property`. Ostaju netaknuti.
- Naslovna fotografija je `images[0]` (`toSummary`). Redosljed fotografija određuje naslovnu.
- `generateStaticParams` na `/nekretnine/[slug]` i `sitemap.ts` čitaju slugove iz repozitorijuma, pa `next build` danas ne traži bazu. Mora tako i ostati.
- `next/image` je u `PropertyCard` i `Gallery`. `next.config.ts` ima `localPatterns` samo za `/images/**?v=<IMAGE_VERSION>`.
- Nema `middleware.ts`/`proxy.ts`, nema auth koda. `CLAUDE.md` je odloženo bazu/auth do izričitog zahtjeva (sada odobreno, vidi §10).
- Next 16 Server Actions same porede `Origin` i `Host`/`X-Forwarded-Host` (`serverActions.allowedOrigins`); Route Handlers ne.
- Proxy (`proxy.ts`) buffer-uje tijelo zahtjeva do `proxyClientMaxBodySize` (podrazumijevano 10 MB) i odsijeca ostatak. Zato upload ruta ne smije biti u matcheru.

## 2. Arhitekturalne odluke [ODLUKA]

1. Filtriranje ostaje JS logika nad keširanim indeksom. ~1.000 oglasa je orijentacioni prag za razmatranje SQL-a; odluka na osnovu mjerenja.
2. `unstable_cache` + tagovi u postojećoj konfiguraciji. **Ne** uključivati `cacheComponents`.
3. Upload: samo WebP. AVIF se ne implementira.
4. Original se ne čuva. Master je najveća varijanta (do 2560 px), visok kvalitet, bez upscale-a.
5. Fotografije su javno dostupne po nasumičnom UUID ključu, bez DB provjere, u DEV i kasnije u produkciji. `/media` handler samo validira ključ, servira fajl i šalje immutable keš. **UUID nije autorizacija:** svako ko zna URL vidi fotografiju bez obzira na status oglasa. Svjesno prihvaćen kompromis. **ZATVORENO:** `/media` ne provjerava status objave i to se ne otvara ponovo.
6. Slug se zaključava nakon prve objave.
7. Zadržati demo podatke, `is_demo`, `DemoNotice`, URL-ove, SEO i „Sačuvano“. Hero, lokacije i tim ostaju statični.
8. PK je `text`; fixture ID-jevi se čuvaju; novi zapisi `crypto.randomUUID()`.
9. **Bez 2FA, konačno.**
10. Bez Redisa, mikroservisa, vanjskog CMS-a, object storage-a, zasebnog backend servisa.

## 3. Ciljna arhitektura i odstupanja od SE

```
src/db/              schema.ts, auth-schema.ts            drizzle/ (migracije)
src/lib/server/      db, auth, authz, secure (omotači), audit, ratelimit, ip, mail, storage, images, cleanup, log
src/data/            repository.ts (DB implementacija istog interfejsa), public-queries, admin-queries
src/app/admin/       prijava, nekretnine, tim, pozivnica, lozinka
src/app/api/         auth/[...all], admin/photos (samo upload binarnih podataka)
src/app/media/[...key]/route.ts
src/proxy.ts         samo UX preusmjerenje; matcher NE obuhvata /api/admin/photos
src/instrumentation.ts   cleanup (samo Node runtime)
scripts/             create-owner.mjs, seed-demo.mjs, orphans.mjs, migrate.mjs
```

| Tema | SE | AleksicCapital |
|---|---|---|
| Keš | LRU u procesu, `clearCache()` na svaku admin akciju | Next Data Cache, tagovi, `updateTag` u Server Actions |
| Auth | + 2FA, customer, verifikacija | owner/admin, `disableSignUp`, bez 2FA |
| Omotači | `secureAction`/`secureRoute`/`pageGate` | isto načelo: nivo se deklariše i provjerava server-side u svakoj stranici, Server Action i Route Handler; `proxy.ts` je samo UX |
| Origin | Astro `checkOrigin` | Server Actions: Next + `allowedOrigins`; Route Handlers: ručna provjera |
| Cleanup | `setInterval` u middleware-u | `instrumentation.ts`, Node runtime, jednom po procesu |
| Slike | AVIF + WebP, 480/960/1600, Caddy | samo WebP 480/960/1440/1920/2560, custom loader |

Greške SE reference koje se ne prenose: `se_app` s viškom prava nad `audit_log` i drugim bazama (DB-03/04); tokeni u putanji (koristiti fragment); `search_path` nije fiksan u SECURITY DEFINER funkcijama; brisanje fajlova prije commita; keš cijelog kataloga na svaku izmjenu; čišćenje koje ne pokriva pozivnice i siročad.

## 4. Model podataka (faza 1)

- **`property`** prati tip `Property`. Identitet: `id text PK`, `slug UNIQUE`, `reference UNIQUE (gdje nije null)`, `is_demo`. Statusi: `publication` (`draft|published|archived`), `availability` (`available|reserved|sold|rented`), `featured`, `published_at`, `slug_locked`. Klasifikacija: `transaction`, `kind`, `structure` (PG enumi). Sadržaj: `title`, `summary`, `description text[]`. Lokacija: `city`, `district`, `location_note`, `distance_to_center_m`, `nearby jsonb` (zod). Mjere i opisna polja kao u tipu. Rent polja: `deposit_cents`, `available_from`, `minimum_lease_months`. `amenities text[]`, `agent_slug`, `created_at`, `updated_at`.
- **Cijene su integer u centima** (`price_cents`, `deposit_cents`), `null` = „cijena na upit“. **Opseg:** `int4` staje na 21.474.836,47 €, što je premalo za skuplje objekte, pa su kolone `bigint` (drizzle `mode: 'number'`, sigurno do 9·10^15). Konverzija: `euro × 100` pri upisu, `cents / 100` pri čitanju; javni `Price.amount` ostaje cijeli euri i prikaz se ne mijenja. CHECK `price_cents >= 0`, a konverzija odbija ne-cijele vrijednosti.
- **`property_image`**: `id`, `property_id` (FK CASCADE), `storage_key UNIQUE`, `width`, `height`, `alt`, `position`, `credit`, `illustrative`. UNIQUE(`property_id`,`position`) DEFERRABLE.
- **CHECK:** `area > 0`, `floor <= total_floors`, opseg `year_built`, rent polja samo za `rent`, `published_at` obavezan kad je `published`, najviše 6 istaknutih (provjera u transakciji uz zaključavanje).
- **Auth i ostalo:** `user` (+ `role`, `banned`), `session`, `account`, `verification`, `rate_limit`, `admin_invitation`, `audit_log` (`ac_app`: samo SELECT, INSERT; čišćenje kroz `purge_audit_log()` sa fiksnim `search_path`). Nema `two_factor`, `used_token`, `promo_*`.
- **Indeksi:** parcijalni nad `publication='published'` (`transaction, availability, published_at desc`; `city`; `kind`), GIN `amenities`, parcijalni `featured`, `property_image(property_id, position)`.
- **Migracije:** generate → pregled → migrate, kao `ac_owner`. Primijenjena migracija se ne mijenja. Expand/contract.
- **DB uloge:** `ac_owner` (vlasnik, migracije, `MIGRATE_DATABASE_URL`), `ac_app` (runtime, `DATABASE_URL`, DML bez DDL/DROP, bez UPDATE/DELETE nad `audit_log`, bez CONNECT na druge baze, nema nasljeđivanja kroz `PUBLIC`).
- **Seed:** idempotentan po `id`/`slug`, ne prepisuje naknadne admin izmjene (`ON CONFLICT DO NOTHING`), čuva ID-jeve, slugove, redosljed fotografija, SEO i `is_demo`. Radi tek kad postoji image pipeline (faza 1 prije faze 2).

## 5. Autentifikacija i autorizacija (faza 4, 7)

- Better Auth, email i lozinka, `disableSignUp: true`. Nalozi nastaju samo kroz CLI (`create-owner.mjs`, TTY), prihvatanje pozivnice i reset. Mehanizam (potvrđen u fazi 0, vidi izvještaj): `(await auth.$context).internalAdapter` + `ctx.password.hash`, bez vlastitog hashovanja i bez direktnih upisa u tabele.
- Uloge `owner`, `admin`. Nema customer naloga ni javne registracije.
- Sesija: apsolutnih 24 h za staff (provjera po `createdAt`), `cookieCache` isključen, prefiks `ac`, HttpOnly, SameSite=Lax, Secure kad je `BETTER_AUTH_URL` https. Sesije se brišu pri promjeni/resetu lozinke i deaktivaciji.
- Rate limit u bazi: po putanji (Better Auth `customRules`, po IP-u), HIBP + lista čestih lozinki, SMTP provjera prije putanja koje šalju mejl. Poslije recenzije 2026-12-08 (nalaz 3) **nema tvrde blokade po samom emailu** (napadač koji zna email ne smije zaključati tuđu prijavu/reset/pozivnicu): prijava = ključ email+IP (10/15 min) + poseban limit po IP-u (40/15 min); zahtjev za reset = email+IP (3/15 min) + IP (10/15 min), a viši prag po mejlu (6/sat, svi IP-ovi) samo **ne šalje mejl** uz isti generički odgovor (mail bombing, bez 429); prihvatanje pozivnice = token+IP (10/15 min) + IP (20/15 min). Neuspjesi prijave za jedan email (svi IP-ovi) iznad 20/sat daju najviše JEDAN audit događaj `auth.login.repeated_failures` po nalogu i satu, i samo za stvaran nalog (nasumični emailovi ne pune audit). Ključevi su heševi (`email-ip:`, `token-ip:`, `ip:`, `email:`). **Rezidualni rizik:** distribuiran napad sa mnogo IP adresa nije zaustavljen ovim limitima (svaki IP ima svoj budžet); odbrana je politika lozinki + HIBP, audit upozorenje i mrežni sloj (edge) u infra fazi. Bez `TRUSTED_PROXIES` svi dijele jedan bucket po putanji, pa je to dozvoljeno samo u dev/test konfiguraciji.
- Pozivnice: jednokratne, 48 h, SHA-256 tokena u bazi, token u fragmentu linka. Deaktivacija = `banned` + brisanje sesija. Zadnji aktivni owner je zaključan (`FOR UPDATE`).
- `trustedOrigins`, `TRUSTED_PROXIES` i izvođenje IP adrese samo iz zaglavlja koje postavlja naš handler.
- Svaki zaštićeni page/Action/Route Handler zove `requireAdmin()`/`requireOwner()`; nova ruta bez provjere obara test. Audit bez lozinki, tokena i emailova.

## 6. Admin panel (faze 5–7)

Mobilni prvo, postojeći design tokeni, crnogorski (latinica, ijekavica). Lista (pretraga, filteri, paginacija), forma oglasa, statusi i dostupnost, istaknuti (max 6), preview prije objave, tim i pozivnice (owner), pregled audita. Objavljene oglase arhivirati; trajno brisanje samo za draft uz potvrdu. `agentSlug` validirati protiv `agency.team`. Gradovi i tipovi ostaju statični u kodu. Bez CRM-a, analitike, kompleksnih rola. **Objava je onemogućena dok nisu implementirani i verifikovani svi uslovi: naslov, tip, transakcija, grad, površina i najmanje jedna validna fotografija.**

## 7. Fotografije (faze 1 i 6)

- Disk u `UPLOADS_DIR` (apsolutna putanja iz env-a); u bazi ključ, dimenzije, redosljed. Ključ `properties/<propertyId>/<uuid>`; varijante `<key>-<w>.webp`.
- Ograničenja: do 40 fotografija po oglasu, 15 MB po fajlu, `limitInputPixels`, stvarni format kroz `sharp().metadata()`, `rotate()`, EXIF/GPS se uklanja (bez `withMetadata`), širine 480/960/1440/1920/2560 bez upscale-a, WebP.
- **HEIC nije podržan.** `<input accept="image/jpeg,image/png,image/webp">`; HEIC koji ipak stigne odbija server jasnom porukom. Bez biblioteka za konverziju. Automatsku konverziju na iOS-u ne smatrati garantovanom. **Faza 6 mora imati test sa stvarnim iPhone-om (Photos i Files); bez uređaja test se vodi kao „pending manual verification“, ne kao prošao.**
- Upload je Route Handler `POST /api/admin/photos` (jedan fajl po zahtjevu), sa vlastitom autentifikacijom, autorizacijom, Origin provjerom i validacijom. Sve ostalo (redosljed, naslovna, brisanje, izmjene) ide kroz Server Actions + `updateTag`.
- Brisanje fajlova tek poslije uspješnog commita; rollback i čišćenje pri neuspjelom uploadu; `scripts/orphans.mjs` poredi disk i `property_image` (izvještaj, brisanje samo uz `--delete`).
- Custom `loader` za upload fotografije bira najbližu varijantu; bez dvostruke optimizacije. Statičke slike ostaju na postojećem Next Image pipeline-u.
- **Acceptance:** valjana fotografija od 14 MB prolazi cijeli pipeline; fajl preko limita je odbijen.

## 8. Caching i frontend (faza 3)

- `getPublishedIndex()` (`unstable_cache`, tag `catalog`) vraća samo ono što trebaju kartice, filteri i sortiranje; bez opisa i punih galerija. Detalj ide kroz zaseban query (`property:<slug>`). Provjeriti limit veličine unosa u Data Cache; test mjeri serijalizovanu veličinu indeksa za 500 reprezentativnih oglasa.
- Serijalizacija: `Date` → string; contract test fixture vs DB pokriva razlike.
- **Invalidacija:** sve mutacije oglasa i fotografija (redosljed, naslovna, brisanje, izmjene, objava, arhiva, dostupnost, cijena, istaknuti) idu kroz Server Actions sa `updateTag`. Route Handler (upload) koristi `revalidateTag`; ako prvi sljedeći javni zahtjev vidi stare podatke, koristi se dokumentovana opcija za trenutno isticanje. **Acceptance:** prvi javni zahtjev poslije mutacije vraća novu verziju (katalog, detalj, početna, `/api/nekretnine`, sitemap).
- **Dokaz „build bez baze“** (faza 3): `next build` uz zaustavljen db kontejner (`docker compose stop db`) ili uz `DATABASE_URL` na nedostupan host. Sam uspješan `next build` nije dokaz, jer Next učitava `.env`.
- **Test ruta** `POST /api/test-helpers/invalidate` (faza 3) postoji samo za testove i vraća 404 bez `AC_TEST_HELPERS=1` i `AC_TEST_TOKEN` (testirano na produkcijskom buildu). **Uklanja se u fazi 5**, kad testovi pređu na prave Server Actions.
- `next build` prolazi bez baze (`generateStaticParams` ne smije tražiti bazu; sitemap dinamičan). Novi oglasi su vidljivi bez builda.
- Javni query layer ima `publication='published'` ugrađen u svaku funkciju. Draft i archived nisu dostupni u katalogu, detalju, sitemapu ni API-ju. Sold/rented zadržavaju postojeće ponašanje. Admin stranice i privatni podaci: `no-store`.

## 9. Cleanup

`cleanup.ts` se pokreće iz `instrumentation.ts` samo kad je `NEXT_RUNTIME === 'nodejs'`; jedna inicijalizacija po procesu, bez preklapanja, greške se hvataju i loguju, ne radi tokom builda. Briše samo: istekle sesije, `verification`, `rate_limit` stariji od 24 h, istekle/iskorišćene pozivnice, `audit_log` kroz `purge_audit_log()`. Mora raditi sa pravima `ac_app`.

## 10. Projektna pravila (`CLAUDE.md`)

Ažurirani su pasusi koji su blokirali backend/DB/auth. Dodata pravila: deny-by-default, server-side autorizacija, migracije generate → pregled → migrate, primijenjene se ne mijenjaju, ne čitati stvarne `.env` ni prikazivati secrets (`.env.example` za dokumentaciju), bez commit/push bez odobrenja, bez pristupa produkciji bez odobrenja, bez nepovezanih refaktora, svaka faza ima testove i kriterijume. SE pravila o e-commerce-u, Astru, customer nalozima, promocijama i 2FA nisu preuzeta.

## 11. DEV infrastruktura

Lokalni Compose: Postgres 17 (`127.0.0.1:5433`), Mailpit (SMTP `1026`, UI `8026`); portovi ne kolidiraju sa SE (5432/1025/8025). Baze: `aleksic_capital` (dev), `aleksic_capital_test` (testovi), `ac_decoy` (provjera izolacije). Test guard odbija destruktivne testove ako host nije lokalan, ime baze ne završava na `_test` ili je URL isti kao `DATABASE_URL`. Kod ne zavisi od hosta: radi sa bilo kojim validnim `DATABASE_URL`, `UPLOADS_DIR` i `BETTER_AUTH_URL`.

**Buduća faza, van obima (bez razrade):** Infrastructure & Deployment (OVH, zajednička instanca ili zasebni Postgres, mreže, Caddy, CI/CD, secrets, backup i off-site backup, Caddy serviranje `/media`, produkcioni security headeri, read-only FS).

**USLOV za tu fazu (obavezan, ne razrađuje se ovdje):** aplikacija je dostupna isključivo preko Caddy-ja svog sajta. Na mreži sa aplikacijom smiju biti samo taj Caddy i `db`, jer `TRUSTED_PROXIES` ne razlikuje proxy od klijenta (Next upisuje `X-Forwarded-For` samo kad ga nema). Zajednička mreža sa drugim sajtovima nije dozvoljena.

## 12. Faze

Zajedničko za svaku fazu: deliverables, zavisnosti, testovi i kriterijumi ispod; `lint`, `typecheck`, `test`, `build` i Playwright zeleni. **Git:** implementacija ide samo na granu `backend` (iz `dev`), jedan commit po završenom i verifikovanom koraku; bez pusha, merge-a i deploymenta bez odobrenja.

| # | Faza | Deliverables | Zavisi | Verifikacija / prihvatanje |
|---|---|---|---|---|
| 0 | Development foundation | Compose (Postgres, Mailpit), uloge i baze, env, dependency-ji, Drizzle config, `db.ts`, test DB guard, spike Better Auth + Next 16 + nextCookies, owner/pozivnica mehanizam uz `disableSignUp`, spike Sharp/WebP i 14 MB upload kroz Route Handler | – | Izvještaj `docs/plans/backend-admin-phase-0.md`; privilegije i izolacija testirani; spike na stvarnom runtime-u |
| 1 | DB šema i image foundation | `schema.ts`, `auth-schema.ts`, migracije, `storage.ts`, `images.ts` (WebP varijante), `/media` handler | 0 | Migracije od nule; `ac_app` bez DDL i bez UPDATE/DELETE nad `audit_log`; image testovi (format, veličina, dimenzije, EXIF, traversal, rollback) |
| 2 | Seed i repozitorij | Idempotentan seed nekretnina i fotografija, `DbPropertyRepository`, public query layer, contract testovi | 1 | Dvostruki seed = isti podaci i bez gaženja admin izmjena; contract test fixture vs DB (uklj. `Date`); postojeći testovi prolaze |
| 3 | Javni frontend i keš | Repozitorij u stranicama, `unstable_cache` + tagovi, `getPublishedIndex`, dinamički sitemap, `generateStaticParams` bez baze, loader | 2 | `next build` bez baze; draft/archived izolovani; veličina indeksa za 500 oglasa; regresija javnog sajta (Playwright, 390/768/1024/1440/1920) |
| 4 | Autentifikacija i autorizacija | Better Auth, prijava/odjava, sesije 24 h, rate limit, audit, `create-owner.mjs`, `proxy.ts`, omotači | 1 | Matrica owner/admin/gost nad svim stranicama, Actions i rutama; istek i opoziv sesije; Origin; `proxy` ne obuhvata `/api/admin/photos` |
| 5 | Admin CRUD | Lista, pretraga, filteri, paginacija, forma, zod, statusi, dostupnost, istaknuti (max 6), preview, brisanje drafta; objava zaključana do faze 6 | 3, 4 | CRUD i validacija; izmjena vidljiva bez builda; prvi javni zahtjev poslije mutacije vraća novo |
| 6 | Admin fotografije | Upload (Route Handler), redosljed, naslovna, brisanje, orphans skripta, mobilni upload; otključava objavu | 5 | 14 MB prolazi, preko limita odbijeno; HEIC odbijen porukom; invalidacija; **iPhone test (Photos i Files) ili „pending manual verification“** |
| 7 | Tim | Pozivnice, nalozi, deaktivacija, reset i promjena lozinke, pregled audita, zaštita zadnjeg owner-a | 4 | Pozivnica jednokratna i ističe; deaktivacija ubija sesije; zadnji owner zaključan. **Slanje mejla se testira kroz Mailpit iz dev compose-a (stvarna isporuka, ne samo mok); start-guard u produkciji (`NODE_ENV=production`) odbija prazan, `mailpit`, `localhost` i `127.0.0.1` SMTP host.** |
| 8 | Security i regresija | Security, DB, integracioni, E2E i frontend regresioni testovi, dokumentacija, finalna DEV verifikacija | 5, 6, 7 | Svi testovi zeleni; nepokriveno je izričito navedeno. **Caddy `tls internal` test je obavezan i prolazi nezavisno od `CI` varijable** (bez Docker slike pada) |
| – | Infrastructure & Deployment | buduća faza | – | van obima |

## 13. Test plan (sažetak)

vitest (`src/**/*.test.ts`) ostaje. `vitest.db.config.ts` + `tests/db/**` (`--no-file-parallelism`, samo `aleksic_capital_test`, guard obavezan): migracije i seed; efektivne privilegije (uklj. nasljeđivanje kroz `PUBLIC`) i izolacija od drugih baza; auth matrica; rate limit i opoziv sesije; Origin/CSRF; CRUD i CHECK-ovi; upload, redosljed, brisanje; draft/archived izolacija; cache invalidacija; veličina indeksa; contract fixture vs DB; Playwright regresija; build smoke bez baze.

## 14. Otvoreno

- iPhone test upload-a (faza 6) zavisi od fizičkog uređaja.
- Dugoročno: AVIF nije planiran, original se ne čuva (ne može se kasnije izvući veća rezolucija).
- Draft fotografije su javno dostupne po URL-u (§2.5), prihvaćeno i zatvoreno.

## 15. Dopune poslije odobrenja faze 0 (decembar 2026)

Dopune važe uz §5 i §7; gdje se razlikuju, važi ovaj odjeljak.

### A. Better Auth
- `better-auth` je zakucan na tačno `1.7.28` (bez caret), commit `9220db9`. Nadogradnja je zaseban korak sa ponovnim pokretanjem auth testova.
- Test internalAdapter toka (kreiranje owner-a i prihvatanje pozivnice kroz `internalAdapter.createUser` + `linkAccount`) ulazi u suite odmah, u fazi koja uvodi `auth.ts` (faza 4). Do tada ga pokriva spike `npm run spike:auth`.
- Zavisnost od internog API-ja (`auth.$context`, `internalAdapter`, `password.hash`) izolovana je u jednom modulu `src/lib/server/auth-internal.ts`. Ostatak koda zove samo njegove funkcije (`createCredentialUser`, `revokeUserSessions`), pa nadogradnja mijenja jedno mjesto.
- Kreiranje korisnika i credential naloga mora biti atomično: ili jedna DB transakcija (ako adapter prihvata transakcioni klijent), ili kompenzacija (brisanje korisnika ako `linkAccount` pukne) uz test koji prekida drugi korak.
- Javna registracija ostaje isključena (`disableSignUp: true`). Cijeli auth se ne implementira u fazi 1.

### B. Obrada fotografija
- Najviše jedna istovremena obrada po procesu, uz ograničen red čekanja. `sharp.concurrency(1)` i `sharp.cache(false)`.
- Pun red vraća HTTP 503 sa `Retry-After`. Prijem se odbija prije učitavanja cijelog tijela gdje je tehnički moguće (provjera `Content-Length` i slot u redu prije `request.formData()`).
- Dekodiranje jednom (`rotate()` → raw bez metapodataka), sve širine se izvode iz tog međurezultata, jedan WebP enkod po varijanti.
- Mjeri se memorija raw pristupa (RSS prije, vrh, vrijeme) na 12 MP i skoro 50 MP fotografiji. Ako je značajan problem, alternativa se predstavlja prije izmjene odobrenog pristupa.
- Prihvatanje buduće faze uploada (6): pet paralelnih uploada od 12 MP, bez 5xx osim očekivanog 503, bez OOM, vrh RSS dokumentovan.
- U fazi 1 limiter i pipeline se testiraju direktno.

### C. HIBP
Provjera lozinke se mokuje u testovima za slučajeve: kompromitovana, čista, nedostupan servis, timeout, neispravan odgovor, isključena provjera. Stvaran mrežni poziv se verifikuje u auth fazi.

### D. Secure cookie i `TRUSTED_PROXIES`
Testiraju se kroz lokalni Caddy sa `tls internal` u auth fazi. To je samo lokalni test, ne produkciona infrastruktura.

### E. Buduća infra faza: origin i domen (dodato u fazi 7)
- `BETTER_AUTH_URL` mora biti TAČAN javni origin (šema + host + port), jer se iz njega izvode Origin provjera za Actions i Route Handlere, Secure kolačić i apsolutni linkovi u mejlovima (pozivnica, reset). Linkovi se nikad ne grade iz `Host` zaglavlja.
- `www` ↔ apex preusmjerenje (301 na jedan kanonski host) radi se na edge-u (reverse proxy), prije aplikacije; aplikacija ne služi dva origina. Ovo ulazi u fazu „Infrastructure & Deployment“.
