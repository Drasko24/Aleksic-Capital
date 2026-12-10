# SportskaElegancija (SE): referentni izvještaj o backendu (v2)

Datum: 7. 12. 2026. Namjena: ulaz za analizu backenda za AleksicCapital (agencija za nekretnine).

**Izvori:**
- `docs/inventory-2026-12-07.md`: read-only inventar SE repoa, grana `dev`, commit `8be0d43`;
- razgovori o SE do 26. 11. 2026;
- `infra-odluke.md` iz projekta WEBSITES.

v2 zamjenjuje v1. Ispravke u odnosu na v1 su na kraju.

| Oznaka | Značenje |
|---|---|
| **[REPO]** | potvrđeno u kodu inventarom |
| **[DOC]** | samo u `docs/`, izvještaju agenta ili infra odlukama; nije provjereno u SE kodu |
| **[PLAN]** | planirano, predloženo ili odloženo |
| **UNKNOWN** | nema podatka |

## Stanje repoa i deploy-a

- **`dev` (`8be0d43`, 1. 12.)** je 2 commita ispred `origin/main`:
  - `672d2e2` „Produkcijska promjena admin panela“;
  - `8be0d43` kampanje grebalica vezane za prijavu (migracija 0018).
- **`origin/main` (`a5b4896`, 30. 11., PR #7–#9)** sadrži granu `cicd`: uloge, pozivnice, 2FA, deploy bundle, CI/CD.
- **cicd faze 7–8:** gotove po `docs/prompts/se-cicd-progress.md`. Recenzija: 0 P1, 2 P2, 11 P3.
- **`launch-audit`:** nikad pokrenut. Prompt postoji samo u razgovoru.
- **Deploy na server: UNKNOWN.**
  - `deploy.yml` se pokreće na push u `main`.
  - `docs/security/production-image-audit.md` (26. 11.) kaže da pravi CI run još nije bio izvršen.
  - Da li je sajt živ ne vidi se iz repoa.
- `docs/handoff.md` je zastario (stanje od 15. 10.).

---

## 1. Stack, arhitektura, organizacija koda

**Arhitektura:** monolit Astro SSR (`@astrojs/node` standalone). UI, admin, Actions i API su u jednom Node procesu [REPO].

| Komponenta | Verzija [REPO] |
|---|---|
| astro | 7.4.13 |
| @astrojs/node | 11.1.14 |
| better-auth | 1.7.28 |
| drizzle-orm / drizzle-kit (dev) | 0.45.4 / 0.31.11 |
| DB driver | postgres.js 3.4.9 (`pg` nije instaliran) |
| sharp | 0.35.5 |
| zod | 4.6.7, tranzitivno kroz `astro:schema`; nije u `package.json` |
| nanostores | 1.5.5 |
| nodemailer | 10.6.1 |
| jose | 6.2.18 |
| Testovi | `node --test` (Vitest nije instaliran) |
| Node image | `node:24.22.3-alpine@sha256:…` (sva tri stage-a) |
| Postgres image | `postgres:17.11-alpine@sha256:…` |
| Caddy sajta | `caddy:2.11.9-alpine@sha256:…`; stage `caddy` u Dockerfile-u, koji koristi samo `tests/load`, je `2.11.7` bez digesta |

**Ključne putanje [REPO]:**

| Putanja | Sadržaj |
|---|---|
| `src/actions/secure.ts` | omotač `secureAction` (nivo pristupa, invalidacija keša) |
| `src/actions/admin.ts`, `team.ts`… | Actions po oblasti |
| `src/lib/server/auth.ts` | Better Auth konfiguracija |
| `src/lib/server/authz.ts` | `requireAdmin`, `getAuth`, `TwoFactorRequired`, `ADMIN_MAX_AGE` |
| `src/lib/server/page.ts` | `pageGate` za stranice |
| `src/lib/server/catalog.ts`, `cache.ts` | upiti kataloga i keš |
| `src/lib/server/storage.ts`, `images.ts` | fajlovi i obrada slika |
| `src/lib/server/cleanup.ts`, `ratelimit.ts` | čišćenje tabela, `consume()` |
| `src/lib/auth-client.ts` | klijent za auth |
| `src/middleware.ts` | nivo pristupa, Origin, zaglavlja, `startCleanup()` |
| `src/db/schema.ts`, `src/db/auth-schema.ts` | šema |
| `drizzle/` | migracije 0000–0018 |
| `scripts/` | `create-owner.mjs`, `admin-create.mjs`, `seed-owner.mjs`, `migrate.mjs`, `build-images.mjs` |
| `deploy/` | `compose.yml`, `db-roles.sh`, `caddy/Caddyfile` |
| `tests/` | `security/`, `stack/`, `deploy/`, `load/` |
| `astro.config.mjs` | CSP |
| `.github/workflows/deploy.yml` | CI/CD |

---

## 2. PostgreSQL, šema, ORM, migracije, seed

**Baza i nalozi [REPO]:**
- Baza `sportska_elegancija`, superuser `se`.
- Uloge pravi `deploy/db-roles.sh` pri prvom startu baze:
  - `se_owner` za migracije (`MIGRATE_DATABASE_URL`);
  - `se_app` za runtime (`DATABASE_URL`).
- `se_app` nema DELETE nad `audit_log`. Stari zapisi se brišu samo kroz `purge_audit_log()` (migracija 0016).

**Tabele [REPO]:**

| Grupa | Tabele |
|---|---|
| Domen SE | `product` (slug, cijena u centima, status `draft/published/archived`, era), `product_variant` (veličina, zaliha), `product_image` (`storage_key`, dimenzije, uloga), `discount`, `promo_campaign`, `promo_card`, `promo_claim` (HMAC kanonskog emaila) |
| Opšte | `audit_log` (bez lozinki, tokena i emaila), `used_token` (SHA-256 iskorišćenih jednokratnih linkova), `admin_invitation` (SHA-256 tokena, 48 h, jednokratna) |
| Better Auth | `user` (+ `role`, `banned`, `first_name`, `last_name`, `birth_date`, `two_factor_enabled`), `session`, `account`, `verification`, `rate_limit`, `two_factor` |

**Migracije:**
- Drizzle, `drizzle/`, zadnja je 0018 [REPO].
- U produkciji servis `migrate` pokreće `node scripts/migrate.mjs` kao `se_owner` [REPO]. Poziva ga `site-deploy` prije `up --wait` [DOC, infra].
- Pravila [DOC]: primijenjena migracija se ne mijenja; samo expand/contract.

**Seed:** `scripts/seed-owner.mjs`, `scripts/admin-create.mjs` [REPO]. Tačna namjena svake skripte je UNKNOWN.

**Indeksi i timeouti:**
- Ispravke iz perf faze (paginacija 24 po strani, bez N+1, „Legende“ sa 167 ms na 1,6 ms) [DOC].
- Spisak indeksa je UNKNOWN.
- Vrijednosti `statement_timeout`, `lock_timeout` i `connect_timeout` su UNKNOWN; inventar ih nije obuhvatio.

**DB-01/DB-02** (`se_app` ne smije DDL i DROP): konačni status je UNKNOWN. U `docs/perf/report-2026-11-25.md` stoji kao „Otvoreno“.

---

## 3. Autentifikacija, autorizacija, admin nalozi, sesije

**Better Auth (`src/lib/server/auth.ts`) [REPO]:**
- **Plugini:**
  - `twoFactor` (TOTP + šifrovani rezervni kodovi; ključ se prikazuje kao tekst, bez QR-a);
  - `haveIBeenPwned` (spoljni API, `HIBP_ENABLED`; putanje sign-up, reset i change-password);
  - `captcha` (Turnstile), samo kad je `CAPTCHA_ENABLED=true`.
  - Admin plugin nije uključen: uloge vodi vlastiti kod kroz `user.role` i `user.banned`.
- **Sesija:**
  - `expiresIn` 30 dana, `updateAge` 1 dan, `freshAge` 10 min, `cookieCache` isključen;
  - za admina dodatno apsolutnih 24 h od prijave (`ADMIN_MAX_AGE` u `authz.getAuth`).
- **Rate limit:** `storage: "database"`, globalno 100 zahtjeva / 60 s, plus pravila po putanji:

  | Putanja | Limit |
  |---|---|
  | `/sign-in/email` | 5 / 60 s |
  | `/sign-up/email` | 5 / h |
  | `/request-password-reset` | 10 / h |
  | `/reset-password` | 10 / h |
  | `/send-verification-email` | 5 / h |
  | `/change-password` | 10 / h |
  | `/delete-user` | 5 / h |

  Dodatno `consume()` u hook-ovima: prijava 10 / 15 min po emailu, reset 3 / h po emailu, `requirePassword` 5 / 15 min po korisniku.
- **Kolačići:** prefiks `se`, `httpOnly`, `sameSite: lax`. `secure` je uključen samo kad `BETTER_AUTH_URL` počinje sa `https://`.
- **`trustedOrigins`:** iz `BETTER_AUTH_TRUSTED_ORIGINS`.
- **IP:** `ipAddressHeaders: [CLIENT_IP_HEADER]`; zaglavlje postavlja samo ruta `/api/auth`; `TRUSTED_PROXIES` iz env-a. Da li se `peer-address.mjs` (preload) još koristi je UNKNOWN.
- **Email i lozinka:**
  - `autoSignIn` isključen;
  - `requireEmailVerification: false` (kupovina traži `verified`);
  - reset token 30 min; `revokeSessionsOnPasswordReset`;
  - verifikacija mejla ističe za 1 dan;
  - `deleteUser` uključen (staff se ne briše);
  - promjena emaila ukinuta.
- **Pravila za lozinke:** minimalna dužina i lokalna lista čestih lozinki su UNKNOWN. Potvrđen je samo HIBP.

**Uloge `owner` → `admin` → `customer` [REPO]:**
- `team.invite`, `setRole`, `deactivate`, `activate` i `resetPassword` su samo za owner-a. `team.acceptInvite` je javna; token pozivnice je sam autorizacija.
- Prvi owner i nužda idu kroz `scripts/create-owner.mjs`, sa opcijama `--reset-password` i `--reset-2fa`.
- **`requireAdmin` zahtijeva 2FA za `admin` i `owner`;** bez 2FA preusmjerava na `/admin/2fa`.

**Autorizacija [REPO]:**
- Actions idu kroz `secureAction`, a rute kroz `secureRoute`, sa nivoom `public | user | verified | admin | owner`. Stranice štiti `pageGate`.
- Middleware provjerava nivo prije validacije ulaza, traži `Origin` na Actions i odbija Action bez deklarisanog nivoa.
- Automatska authz matrica: postojanje i obuhvat u inventaru nisu provjereni. Spominju se `roles.test.ts`, `admin-actions.test.ts`, `auth-flows.test.ts` i `origin.test.ts`.

**Iz v1, a kod ih ne potvrđuje** (UNKNOWN ili drugačije):
- eksponencijalno zaključavanje naloga do 24 h;
- limit od 20 pokušaja po IP-u za 15 min;
- sesija od 8 h sa neaktivnošću od 1 h;
- `/admin/sigurnost`.

---

## 4. Admin panel, CRUD, API, validacija

**Actions [REPO]:**

| Nivo | Actions |
|---|---|
| `admin` | `admin.saveProduct`, `saveDiscount`, `deleteDiscount`, `setStatus`, `uploadImage`, `uploadImages`, `saveCoverImages`, `deleteImage`, `saveCampaign`, `endCampaign`, `redeemCode`, `setBanned` |
| `owner` | `team.*` (osim `acceptInvite`) |
| `user` | `account.revokeSession`, `revokeOtherSessions` |
| `verified` | `promo.claim` |
| `public` | `account.checkPassword`, `cart.quote`, `team.acceptInvite` |

**API rute [REPO]:**

| Ruta | Nivo |
|---|---|
| `GET /health` | public |
| `GET /api/trazi` | public |
| `ALL /api/auth/[...all]` | public (Better Auth radi vlastite provjere) |
| `GET /media/[...key]` | public (rezervna; u produkciji `/media` servira Caddy) |
| `GET/POST /odjava` | public |
| `POST /api/checkout` | verified |
| `GET /api/admin/pretraga`, `GET /api/admin/predlozi` | admin |

**Admin stranice:** `/admin/prijava` (sa 2FA korakom), `/admin/2fa`, `/admin/tim` [REPO]. Ostale admin stranice nisu inventarisane.

**Validacija:**
- zod kroz `astro:schema` u Actions [REPO]. Da li je svuda `.strict()` je UNKNOWN.
- **ORIGIN-01 (PRIHVAĆENO):** Action sa `application/json` i tuđim Origin-om vraća 200. U browseru nije iskoristivo, a pokriveno je testom `origin.test.ts`.

---

## 5. Fotografije [REPO]

**Skladištenje (`storage.ts`):**
- Disk u `UPLOADS_DIR`; funkcije `put`, `read` i `removeImage`.
- Ključ se validira regexom i provjerom da `resolve` ostaje unutar root-a.
- U produkciji app ne startuje ako `UPLOADS_DIR` nije apsolutan i upisiv.

**Obrada (`images.ts`):**
- Max 15 MB; jpeg/png/webp prepoznati preko `sharp().metadata()`.
- `rotate()` po EXIF-u; metapodaci (EXIF/GPS) se ne zadržavaju.
- Ključ je `products/<productId>/<uuid>`, a varijante `<key>-<širina>.<format>`:
  - AVIF (q55) i WebP (q78);
  - širine 480/960/1600, samo ≤ originalu;
  - **original se ne čuva.**

**Serviranje:** Caddy sajta servira `/media/*` read-only sa `max-age=31536000, immutable`. U app-u postoji rezervna ruta `/media/[...key]`.

**Brisanje:**
- `removeImage(storageKey)` briše sve `<uuid>-*` fajlove.
- Poziva se u `admin.ts` za zamijenjenu sliku, poništen upload i `deleteImage`.

**Siročad:** nema periodičnog čišćenja ni poređenja diska sa `product_image`. Fajl ostaje ako proces padne između upisa fajla i commita.

**Statičke slike sajta** pravi `scripts/build-images.mjs` i ne idu u storage.

---

## 6. Docker Compose, mreže, volumeni, Postgres

**Postgres nije instaliran na OVH hostu.** Svaki sajt ima svoj Postgres kontejner u vlastitom compose stacku, a app ga gađa po imenu servisa `db` preko interne mreže.

**`deploy/compose.yml` [REPO]:**

| Servis | Detalji |
|---|---|
| `db` | `postgres:17.11-alpine` (digest), volume `pgdata`, init `db-roles.sh` |
| `migrate` | profil `migrate`, image aplikacije, `scripts/migrate.mjs` kao `se_owner` |
| `app` | `ghcr.io/drasko24/sportska-elegancija:${IMAGE_TAG}`, port 4321 (samo interno), `init: true`, `USER node` (1000:1000) |
| `web` | Caddy 2.11.9, bez `ports`, servira `/media` i proxy-ja na `app:4321` |

**Mreže:**

| Mreža | Opseg | Ko je na njoj |
|---|---|---|
| `internal` | `172.30.1.0/25`, `internal: true` | svi servisi; `web` na `.10` |
| `egress` | `172.30.1.128/25` | samo `app` (SMTP, HIBP, Turnstile) |
| `edge` | external | `web`, alias `sportska-elegancija-web` |

**Volumeni:**
- `pgdata`, named, na root disku (`/var/lib/docker`).
- Bind `/data/sites/sportska-elegancija/uploads`:
  - u `app` kao `/data/uploads` (rw), u `web` kao `/srv/uploads` (ro);
  - `create_host_path: false`; na hostu `chown 1000:1000`.
- `./bundle` → `web:/etc/se-bundle` (ro).
- tmpfs: db `/var/run/postgresql` i `/tmp`; app `/tmp`; web `/config` i `/data`.

**Limiti:**

| Servis | CPU | Memorija |
|---|---|---|
| `db` | 2,5 | 2 GB |
| `app` | 2 | 3 GB |
| `web` | 0,5 | 512 MB |
| `migrate` | bez limita | bez limita |

**Hardening (svi servisi):**
- `read_only`, `cap_drop: ALL`, `no-new-privileges`, `restart: unless-stopped`, json-file logovi 10 MB × 3.
- Izuzeci od `cap_drop`: `db` dobija CHOWN, DAC_OVERRIDE, FOWNER, SETGID i SETUID; `web` dobija NET_BIND_SERVICE.

**Env:** svi servisi čitaju isti `.env`, a lozinke koje servisu ne trebaju prazne se kroz `environment:`.

**Infra sloj [DOC, `infra-odluke.md`; infra repo nije inventarisan]:**
- Edge Caddy (80/443, Let's Encrypt, `protocols h1 h2`) na mreži `edge` `172.30.0.0/24`, IP `172.30.0.10`.
- Deploy tok:
  - CI se spaja kao korisnik `deploy`; ključ je u `authorized_keys` (vlasništvo root-a) sa `restrict,command="deploy-gate <site>"`;
  - `sudo` dozvoljava samo `site-deploy`;
  - `site-deploy`: flock, provjera mounta i diska, pull po SHA, provjera labela, `pg_dump`, migrate, `up --wait`, health kroz edge, automatski rollback.

---

## 7. Bezbjednost, secrets, backup

**Zaglavlja [REPO]:**
- **CSP** je `<meta>` tag iz `astro.config.mjs` sa hash-evima, bez nonce-a i bez `unsafe-inline`:
  - `default-src 'self'`, `img-src 'self' data:`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`.
  - `frame-ancestors` u meta tagu nema efekta; clickjacking stvarno sprječava `X-Frame-Options: DENY`.
- **Middleware** postavlja:
  - `nosniff`;
  - `Referrer-Policy: strict-origin-when-cross-origin`;
  - `X-Frame-Options: DENY`;
  - `Cache-Control`;
  - `X-Robots-Tag` (`noindex` dok `SITE_INDEXABLE` nije `true`).
- **Caddy sajta:** `nosniff`, immutable keš za `/media`, `TRACE` → 405.
- **U SE repou nema:** HSTS, `Permissions-Policy`, `Cross-Origin-*`, CSP kao HTTP zaglavlje. Da li HSTS postavlja edge Caddy je UNKNOWN.

**Env ključevi (samo imena) [REPO]:**
- U `.env.example`:
  - baza i auth: `DATABASE_URL`, `MIGRATE_DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `BETTER_AUTH_TRUSTED_ORIGINS`;
  - aplikacija: `UPLOADS_DIR`, `TRUSTED_PROXIES`, `SITE_INDEXABLE`;
  - mejl: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `MAIL_REPLY_TO`;
  - zaštite: `HIBP_ENABLED`, `CAPTCHA_ENABLED`, `TURNSTILE_SECRET_KEY`.
- **Koriste se, a nisu u `.env.example`:**
  - `POSTGRES_PASSWORD`, `SE_OWNER_PASSWORD`, `SE_APP_PASSWORD`;
  - `SITE_DOMAIN` (build argument);
  - `IMAGE_TAG`, `NODE_ENV`, `HOST`, `PORT`.

**Gdje stoje secrets [DOC]:**
- Na serveru `.env` pod `/srv/sites/<site>/` (root, `0600`).
- U GitHub-u secrets `DEPLOY_SSH_KEY` i `DEPLOY_KNOWN_HOSTS` i variable `DEPLOY_HOST`.
- U repou `gitleaks` sa `.gitleaksignore` za test lozinke.

**Otvoreno iz recenzije i auditâ [REPO/DOC]:**
- `requireTLS` za SMTP 587 nije uključen.
- Deploy job nema `timeout-minutes`.
- Trivy nad pushovanim image-om nije pokrenut.
- Slojevi base image-a fizički zadržavaju npm/yarn.
- Mrtav stage `caddy` u Dockerfile-u.
- **PROMO-01 (PRIHVAĆENO):** aliasi mejla daju novu grebalicu.
- DB-01/DB-02 (vidi tačku 2).
- Lista nije garantovano potpuna, jer agent nije pročitao `report-2026-11-25.md` i `cicd-security-review.md` do kraja.

**Backup:**
- Backup skripte u repou nema.
- `site-deploy` radi pre-deploy `pg_dump` u `/data/backups/<site>/`, zadnjih 10 [DOC]. To je na istom serveru, pa **nije backup**.
- Backup van servera (baza + uploads) je [PLAN] i obavezan je prije pravih kupaca sa nalozima.

---

## 8. Kako se izmjene iz admina vide na frontendu [REPO]

- Javne stranice su SSR, bez statičkog builda i bez ISR-a. Vidljivost izmjene zavisi samo od keša u procesu.
- **`cache.ts`:**
  - LRU u memoriji procesa, samo za javni katalog;
  - TTL 60 s; glavni keš ima najviše 500 ključeva, a pretraga (`?q=`) zaseban LRU od 100;
  - ključevi (`catalog.ts`): `list:<JSON filtera>`, `filters:<JSON>`, `shelves:<limit>`, `facets`, `product:<slug>`;
  - u keš ulazi samo ne-`null` rezultat;
  - single-flight (`inflight`).
- **Invalidacija je potpuna:** `clearCache()` u `finally` svake `admin` Action (`src/actions/secure.ts:66`), i kad Action padne. Nema invalidacije po ključu, pa svaki upload briše cijeli keš (ADR-015).
- Sa više instanci app-a svaka ima svoj keš, pa izmjena kasni do 60 s. Danas radi jedna instanca.
- **HTTP:**
  - `Cache-Control: public, s-maxage=60, stale-while-revalidate=30` za `/katalog` i `/proizvod` bez sesije;
  - ispred app-a nema dijeljenog keša (Caddy ne kešira, Cloudflare je samo DNS), pa zaglavlje nema efekta;
  - zaštićene stranice i `/api/*` imaju `no-store`.
- **Slike:** svaki upload dobija novi uuid, a `/media` je immutable, pa nema zastarjelih slika.
- **Mjerenje [DOC, lokalno, k6]:** p95 sa oko 2,5 s na oko 12 ms. Promjena cijene je kupcima vidljiva za 32 ms.

---

## 9. Ključne odluke i nedostaci

**Odluke i razlozi:**

| Odluka | Razlog |
|---|---|
| Monolit Astro SSR | jedan proces za UI i admin |
| Postgres + Drizzle | tipizirana šema, SQL migracije u gitu |
| Slike na disku, u bazi samo ključ | baza i backup ostaju mali |
| Better Auth, sesije i rate limit u Postgresu | bez Redisa; ADR: prag za Redis nije ispunjen |
| `se_owner`/`se_app` | runtime ne može DDL |
| Mreže `internal` + `egress` + `edge` | baza bez izlaza na internet; javni portovi samo na edge-u |
| Bind mount sa `create_host_path: false` | glasna greška umjesto tihog pisanja na root disk |
| CI bez self-hosted runnera, forced-command SSH | produkcija ne izlaže docker grupu ni širok sudo |

**Nedostaci:**
1. Keš je po procesu i briše se cijeli pri svakoj admin izmjeni. Nije spreman za više instanci.
2. `s-maxage` je bez efekta.
3. Čišćenje tabela je `setInterval` u app procesu (`cleanup.ts`, jednom na sat). Ne pokriva `admin_invitation`, `promo_*` ni siročad slika.
4. Original slike se ne čuva, pa nove veličine ili formati kasnije traže ponovni upload.
5. Nema HSTS ni `Permissions-Policy` u repou. CSP je samo meta tag.
6. Nema off-site backupa. Sve je na jednom VPS-u.
7. `.env.example` je nepotpun (vidi tačku 7).
8. Nekoliko stvari je zastarjelo:
   - komentar u `auth.ts:4` („1.7.8“);
   - `docs/handoff.md`;
   - status perf/security nalaza (DB-01/02, `drizzle-kit` u prod image-u).
9. Javna admin putanja `/admin`. Zaštita je u `pageGate` i `requireAdmin`, ne u skrivanju putanje.
10. HIBP je spoljni poziv iz `app` kontejnera (zato postoji mreža `egress`).

---

## 10. Ponovna upotreba za AleksicCapital

**Bez značajnih izmjena** (preimenovanje sajta, baze, uloga, prefiksa kolačića i GHCR imena):
- `deploy/compose.yml` (db/migrate/app/web, tri mreže, hardening, limiti, bind mount), `deploy/db-roles.sh`, `deploy/caddy/Caddyfile`, Dockerfile (pinovi po digestu).
- Infra repo (edge Caddy, `deploy-gate`, `site-deploy`, RUNBOOK) i `deploy.yml`. Infra je projektovana kao multi-site.
- `secure.ts` (`secureAction`/`secureRoute`), `page.ts` (`pageGate`), middleware (nivo prije validacije, Origin, zaglavlja).
- `auth.ts`: rate limit u bazi, pravila po putanjama, `consume()`, HIBP, opcioni Turnstile, kolačići, `trustedOrigins`, `revokeSessionsOnPasswordReset`, admin apsolutni rok od 24 h.
- `ratelimit.ts`, `cleanup.ts`, `purge_audit_log()`, `audit_log`, `used_token`.
- Pozivnice za staff (`admin_invitation`, `team.*`) i `create-owner.mjs --reset-password`.
- `storage.ts` + `images.ts` (AVIF/WebP, EXIF, uuid ključevi, `removeImage`) i `/media` preko Caddy-ja. Nekretnine imaju više fotografija po oglasu, pa je ovo direktno primjenljivo.
- `cache.ts` (LRU + single-flight, nikad za sesiju).
- `mail.ts` / nodemailer obrazac.
- `tests/security/`, `tests/deploy/`, `tests/stack/` kao okvir.

**Bez 2FA (zahtjev za AleksicCapital).** U novom repou se ovo jednostavno ne prenosi, pa migracija za drop ne treba:
- plugin `twoFactor` u `auth.ts`, zajedno sa uklanjanjem `trustDevice` u hook-u;
- `TwoFactorRequired` i provjera `twoFactorEnabled` u `authz.requireAdmin`;
- preusmjerenje u `page.ts`;
- `twoFactorRedirect` i `totpURI` u `auth-client.ts`;
- `src/pages/admin/2fa.astro` i 2FA korak u `admin/prijava.astro`;
- `--reset-2fa` u `create-owner.mjs`;
- tabela `two_factor` i kolona `user.two_factor_enabled`;
- 2FA testovi u `roles.test.ts`, `create-owner.test.ts`, `helpers.ts` i `admin-actions.test.ts`;
- 2FA pravila u `CLAUDE.md`, `.claude/rules/auth.md`, `.claude/rules/admin-security.md` i ADR-012.

Lista 2FA fajlova potiče iz pretrage po ključnim riječima, ne iz čitanja svakog fajla.

Sve ostale zaštite ostaju: rate limit, HIBP, kratka admin sesija, poništavanje sesija, pozivnice, audit log, Origin provjera i deny-by-default.

**Specifično za SE, ne prenosi se:** `product*`, `discount`, `promo_*`, `cart.quote`, `/api/checkout`, nanostores korpa, `catalog.ts` upiti i ključevi keša.

**Zavisi od odluke za AleksicCapital** (da li postoje javni korisnički nalozi): uloga `customer`, registracija, verifikacija mejla, `deleteUser`, nivoi `user` i `verified`.

---

## Još nepoznato (traži posebne izvještaje)

1. **Infra repo:** edge Caddyfile (HSTS, ostala zaglavlja), stvarna verzija `site-deploy` i `deploy-gate`, koliko je RUNBOOK izvršen.
2. **Server i GitHub:**
   - da li su Actions run-ovi za PR #7–#9 prošli;
   - `docker ps` i `site-compose ps` na serveru;
   - da li je beta ili produkcijski domen živ.
3. **SE repo, dopuna:**
   - DB timeouti i pool;
   - konačni status DB-01/DB-02;
   - spisak indeksa;
   - pravila za lozinke (min dužina);
   - da li se `peer-address.mjs` koristi;
   - postojanje authz matrice;
   - puna lista nalaza iz `report-2026-11-25.md` i `cicd-security-review.md`.

## Ispravke u odnosu na v1

| Tačka | v1 | Stvarno stanje |
|---|---|---|
| Sesije | 8 h / 1 h neaktivnosti | 30 dana / `updateAge` 1 dan; admin apsolutno 24 h |
| Zaključavanje | eksponencijalno do 24 h, IP 20 / 15 min | rate limit u bazi (`/sign-in/email` 5 / 60 s, `consume()` 10 / 15 min po emailu, globalno 100 / 60 s); eksponencijalno zaključavanje nije potvrđeno |
| Lozinke | lokalna lista, bez spoljnog API-ja | HIBP spoljni API, može se isključiti; min dužina UNKNOWN |
| `stale-while-revalidate` | 300 | 30 |
| Invalidacija keša | granularnost UNKNOWN | uvijek briše cijeli keš |
| Mreže | samo `internal` + `edge` | i `egress` za app |
| Testovi | Vitest | `node --test` |
| zod | dependency | tranzitivno kroz `astro:schema` |
| Original slike | nije navedeno | ne čuva se |
| `/admin/sigurnost` | postoji | nije potvrđeno |
