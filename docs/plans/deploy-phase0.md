# Deploy, faza 0: ugovor, SE rješenje, AC sada, šta se pravi

Izvori (samo čitani): `infra/docs/site-contract.md`, `infra/sites/aleksic-capital.conf`, `infra/docs/new-site.md`; SE repo `deploy/`, `Dockerfile`, `.github/workflows/`, `tests/deploy/`. SE repo je u `SportskaElegancija/sportska-elegancija/` (ne `sportska-elegancija/`).

| Ugovor (infra) | SE rješenje | AC sada | Šta se pravi |
|---|---|---|---|
| `deploy/` → `bundle/` 1:1, bez `.DS_Store` | `deploy/{compose.yml,db-roles.sh,caddy/Caddyfile}` | nema `deploy/` | `deploy/{compose.yml,db-roles.sh,caddy/Caddyfile}`, isti raspored |
| Relativne putanje su relativne na `SITE_DIR` | `./bundle/...`, `env_file: .env` | n/a | isto |
| Interpolacija samo `IMAGE_TAG` | `${IMAGE_TAG:?…}` | n/a | isto; ostalo samo kroz `env_file` |
| `image: ghcr.io/<user>/<site>:${IMAGE_TAG:?}` za app i migrate | `ghcr.io/drasko24/sportska-elegancija` | n/a | `ghcr.io/drasko24/aleksic-capital` (= `IMAGE_REPO` u `sites/aleksic-capital.conf`) |
| Bez `pull_policy`, bez `container_name` | ispunjeno | n/a | isto |
| Labele `revision`, `deploy.bundle-sha256` | `ARG` + `LABEL` na kraju Dockerfile-a | nema Dockerfile | isto; hash `tests/deploy/bundle-hash.sh` (kopija SE skripte) nad `git archive <sha>:deploy` |
| `migrate`: profil, vlasnik baze, exit 0/≠0, transakciono, ponovljivo | `migrate` + `scripts/migrate.mjs` | `scripts/migrate.mjs` postoji (drizzle migrator, jedna transakcija) | profil `migrate`, `MIGRATE_DATABASE_URL` (ac_owner); skripta u image-u kao samostalni bundle |
| App: healthcheck, `/health` 200 / 503 bez baze, bez 3xx | Astro ruta `/health` | **nema `/health` rute** | Route Handler `/health` (200; 503 za ≤ 2 s); izuzet iz `proxy.ts` (matcher je samo `/admin`) |
| Caddy sajta: `edge` (external) + alias, bez `ports`, `:80`, `/media` sa diska | `web`, alias `sportska-elegancija-web` | nema | `web`, alias `aleksic-capital-web`; `/media` ro sa uploads; ostalo `reverse_proxy app:3000` |
| `X-Forwarded-For` samo od edge-a (`trusted_proxies static 172.30.0.10/32`) | globalni `servers {}` | n/a | isto; app `TRUSTED_PROXIES=172.30.2.10,172.30.0.10` |
| Baza: samo interna mreža, bez `ports`, named volume, `pg_dump -U <owner>` bez lozinke | `db`, `pgdata`, `db-roles.sh` | dev `scripts/db/init-roles.sh` (ac_admin, više baza, test baze) | `db` sa `POSTGRES_USER=ac`, baza `aleksic_capital`, uloge `ac_owner`/`ac_app` kroz `deploy/db-roles.sh` (samo prod baza, bez test/decoy baza) |
| Uploads bind dugom sintaksom, `create_host_path: false`, vlasnik = UID app-a | `/data/sites/sportska-elegancija/uploads` → `/data/uploads` | dev `./data/uploads` | `/data/sites/aleksic-capital/uploads` → `/app/uploads` (`UPLOADS_DIR`), vlasnik 1000:1000 |
| Nema `ports`, `network_mode: host`, `privileged`, Docker socket; `restart: unless-stopped` | ispunjeno | n/a | isto; CI/test provjera |
| Tajne kroz `env_file: .env`, Mailpit ne postoji u produkciji | prazne `environment:` za tajne koje servis ne treba | `.env.example` nepotpun za prod | isto; `.env.example` dopunjen |
| Edge maskira tokene u logu | Caddy sajta maskira `?token=` i `/reset-password/` | linkovi su `#t=` fragment (ne stiže do servera) | Caddy sajta ipak maskira `token` u error logu i briše Referer (isti obrazac) |
| Podmreže: `172.30.2.0/24`; interna `.0/25`, egress `.128/25`, Caddy sajta `.10` | `172.30.1.x` | n/a | `172.30.2.0/25` (internal), `172.30.2.128/25` (egress), web `172.30.2.10`; poklapa se sa tabelom u `site-contract.md` |
| `/etc/site-deploy/<site>.conf` | n/a (infra repo) | `infra/sites/aleksic-capital.conf` već postoji | ništa u AC; `docs/deploy.md` navodi ključeve (`DB_SERVICE=db`, `DB_NAME=aleksic_capital`, `DB_USER=ac_owner`) |
| CI: GHCR, pun SHA, `concurrency`, pinovan host ključ, `deploy <sha>` | `ci.yml` + `deploy.yml` | nema `.github/` | `ci.yml` + `deploy.yml` po SE obrascu, pinovi preuzeti iz SE workflow-a |
| Simulacija | `tests/deploy/simulate.sh` + `edge.Caddyfile` | nema | `tests/deploy/simulate.sh` (projekat `ac-sim`), `edge.Caddyfile` |
| Runtime image bez dev alata | `deps` stage + `rm -rf` drizzle-kit/@esbuild-kit | `drizzle-kit`, `vitest`, `tsx`, `playwright` su devDependencies | Next `standalone` (samo praćeni fajlovi), skripte bundlovane esbuild-om u build stage-u; CI provjera pada ako se dev alati nađu |

## Odstupanja od SE koja su namjerna
- Uvezeno iz SE otvorenih nalaza: `requireTLS` za SMTP 587, `timeout-minutes` na svim jobovima, Trivy nad image-om prije pusha (kao SE `deploy.yml`), uklonjeni npm/yarn iz runtime image-a bez mrtvog `caddy` stage-a.
- SE koristi Astro (port 4321, `peer-address.mjs` preload). AC je Next 16: port 3000, `HOSTNAME=0.0.0.0`, `server.js` iz standalone.
- SE `web` servis čita Caddyfile iz `./bundle` uz `--watch`; AC isto (`./bundle:/etc/ac-bundle:ro`).

## Otvorena pitanja (nastavljam sa pretpostavkom)
- **`SITE_DOMAIN`:** `NEXT_PUBLIC_SITE_URL` se ugrađuje u build (`src/config/agency.ts`: canonical, sitemap, JSON-LD), pa build traži domen. Pretpostavka: `aleksiccapital.me` (apex).
- **`migrate` i `import` profili** dijele image sa app-om; import traži `DATABASE_URL` (ac_app) i `UPLOADS_DIR`.
