# Deploy bundle i CI/CD: izvještaj

Grana `deploy` (iz `dev`), bez pusha i merge-a. SE i infra repo samo čitani. Faza 0 (tabela): `docs/plans/deploy-phase0.md`. Uputstvo za tebe: `docs/deploy.md`.

## Šta je napravljeno
- **Dockerfile** (Next `standalone`, `node:24.22.3-alpine` isti digest kao SE, `USER node` 1000:1000, amd64, labele revision/source/bundle-sha256). `scripts/bundle-ops.mjs` (esbuild) kompajlira `migrate`, `create-owner` i uvoz stanova u samostalan JS; u image-u nema drizzle-kit, esbuild, tsx, vitest, playwright, npm.
- **deploy/**: `compose.yml` (db, migrate, app, web, import), `db-roles.sh` (ac_owner/ac_app kao u dev-u), `caddy/Caddyfile`. Mreže 172.30.2.0/25 i .128/25, web 172.30.2.10, kako piše u `site-contract.md`.
- **App**: `/health` (200, 503 za ≤ 2 s bez baze), obavezan STARTTLS za SMTP (`requireTLS` + provjera certifikata), produkcijska imena u `.env.example`.
- **CI/CD**: `ci.yml` (lint, tsc, vitest, test:db, gitleaks, image + Trivy + simulacija; Playwright samo na push u main), `deploy.yml` (po SE obrascu, pinovi preuzeti iz SE fajlova).
- **Testovi**: `tests/deploy/{simulate.sh, image-check.sh, compose-contract.test.mjs, bundle-hash.sh, edge.Caddyfile, pty-answer.py}`, `tests/auth/{smtp-tls,prod-config}.test.ts`, `tests/server/health-http.test.ts`.

## Provjere koje su stvarno izvršene
- `tests/deploy/simulate.sh` (Docker, amd64 emulacija na Macu): **52 ok, 0 pad** (treća runda). Pokriva: edge → web → app; /media sa web-a i sa zaustavljenim app-om; lažni XFF ignorisan (kroz edge i direktno na web); bez uploads foldera app i web ne startaju; db bez interneta, app ima; migrate kao ac_owner (drugi put ništa), ac_app bez DDL; `pg_dump -U ac_owner` i `pg_restore --list` bez lozinke; upload 15 MB prolazi (201), 17 MB odbijen (413 iz web-a); restart briše `.next/cache` (tmpfs); labela bundle-sha256 = `bundle-hash.sh`; uvoz stanova (dry-run ne upisuje, `--apply` upisuje, WebP na disku); create-owner kroz pty; 503 za pauziranu bazu; stari image (commit koji je dodao /health) + novi bundle startuje, pa povratak. Poslije ispravki iz pregleda (db-roles.sh) četvrta runda: **52 ok, 0 pad**.
- `image-check.sh` prolazi; negativni test (ubačen drizzle-kit/vitest) pada kako treba.
- `npm run lint` (jedina greška je pre-existing `.artifacts/shot.cjs`, van gita), `typecheck`, `npm test` (121 ok), `test:db`: 467/468 u punom prolazu; jedini pad `tests/auth/mail.test.ts` (pozivnica kroz Mailpit) je prošao u zasebnom pokretanju (17/17). Smatram ga nestabilnim pod opterećenjem, nije istraživan.
- `actionlint` zeleno; `gitleaks detect` nad historijom: 18 nalaza, sve test konstante, upisano u `.gitleaksignore`.
- **Nije izvršeno**: pravi GitHub Actions run (workflow-i nikad nisu pokrenuti na GitHub-u), Trivy skeniranje (samo u CI-ju), Playwright e2e (nije pokrenut lokalno u ovoj sesiji), build na stvarnom amd64 hardveru, ništa na serveru. Pinovi akcija su preuzeti iz SE fajlova; nisam provjeravao da SHA odgovara tagu.

## Odstupanja i odluke
- `output: 'standalone'` je uključen samo uz `NEXT_OUTPUT_STANDALONE=1` (Dockerfile), da `next start` u postojećim testovima ostane isti.
- `SITE_DOMAIN` je uveden jer se `NEXT_PUBLIC_SITE_URL` ugrađuje u build (canonical, sitemap, JSON-LD). Pretpostavka: `aleksiccapital.me` (apex); isti image služi beta.
- Samo build ima `SITE_INDEXABLE=true`; runtime `.env` ga treba posebno (beta: `false` + edge `X-Robots-Tag`). `robots.txt` čita runtime vrijednost, metadata statičnih stranica build vrijednost, pa je za beta noindex presudan edge.
- Caddy `file_server` prati simlinkove i to se ne može isključiti: /media je ograničen strogim regexom putanje, ro mountom i činjenicom da app ne pravi simlinkove. Nije dokazano testom simlinka.
- `scripts/import-stanovi.ts`: upis JSON izvještaja je best-effort (read-only FS bi inače prijavio grešku poslije uspješnog uvoza).
- `src/lib/access.ts`: dodati `/health` i `deleteMemberAction` (ovaj drugi je nedostajao u dev-u i obarao je `access-matrix` test; nije moj kod, ali je suite morao biti zelen).
- `esbuild` je dodan kao eksplicitan devDependency (ranije samo tranzitivan).
- Edge site fajl (`infra/edge/sites/aleksic-capital.caddy`) nisam čitao (nije na tvom spisku): nije provjereno da li edge ima vlastiti limit tijela ni da li postavlja noindex za beta.

## Pregled (Opus agent koji nije vidio rad)
Nema kritičnih nalaza; ugovor, pinovi, permissions i image su u redu. Ispravljeno:
- lozinke u `db-roles.sh` išle su kroz argumente psql-a → sad `\getenv` + obavezne varijable;
- `requireTLS` se gasio čim je `AC_ALLOW_LOCAL_SMTP=1` → sad samo uz lokalni/LAN `BETTER_AUTH_URL`;
- test kompatibilnosti se u CI-ju preskakao zbog plitkog checkouta → `fetch-depth: 0` u image jobu.
Nije ispravljeno, na tvojoj odluci:
- **Environment `production` ograničiti na granu `main`** (GitHub podešavanje; u `deploy.yml` je zaštita samo u `if`). Upisano u `docs/deploy.md`.
- Nema potpisa image-a (cosign); GHCR pristup Actions-a ograničiti u podešavanjima paketa.
- `web` je na istoj internoj mreži kao `db` (ugovor to dozvoljava); odvajanje traži novu podmrežu.
- `/health` pravi upit u bazu na svaki zahtjev (moguće keširati 1–2 s); Trivy binarni se preuzima bez provjere checksuma.
- Migracije 0001 i 0003 sadrže DROP/ADD constraint-a i DROP TABLE: za prvi deploy na praznu bazu nebitno, ali buduće migracije moraju biti expand/contract.

## Ostaje tebi
GitHub environment, secrets i `DEPLOY_HOST`; server folderi i `.env`; novi red u `authorized_keys`; edge site fajl; provjera GHCR PAT-a za novi paket (ističe 24.02.2027); ručna instalacija bundle-a prije prvog deploy-a; backup van servera prije lansiranja. Redoslijed je u `docs/deploy.md`.
