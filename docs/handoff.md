# Handoff: stanje, komande, odloženo

Grana `backend`, samo DEV. Faze 0–8 završene (izvještaji u `docs/plans/backend-admin-phase-N.md`, sirovi izlazi u `docs/plans/raw/`). Bez pusha, merge-a i deploymenta; infra faza (OVH) nije počela.

## Stanje
- Javni sajt čita PostgreSQL (Data Cache + tagovi), vizuelno identičan stanju prije backenda (pixel-diff 0 izvan fotografija, 6 širina).
- Admin: prijava, oglasi (CRUD, statusi, istaknuti), fotografije (upload, redosljed, naslovna, brisanje), tim (pozivnice, deaktivacija, reset i promjena lozinke), audit.
- Uputstvo za klijenta: `docs/admin-uputstvo.md`.

## Komande
```
npm run db:up                 # Postgres 5433 + Mailpit 1026/8026
npm run db:migrate            # migracije (ac_owner)
npm run auth:create-owner     # prvi vlasnik
npm run lint && npm run typecheck
npm test                      # vitest (jedinični)
npx vitest run -c vitest.db.config.ts   # DB/HTTP/auth testovi (traže db:up, Docker slika caddy:2-alpine)
npx playwright test --reporter=line     # e2e (zasebna baza aleksic_capital_e2e)
npm run photos:orphans        # izvještaj o siročadi (dry-run); --delete uz --min-age-minutes>=5
npm run build                 # radi i bez baze
```
Testovi prave i brišu privremene baze `aleksic_capital_chain_test` i `aleksic_capital_upg_test` kroz `docker exec` (kontejner `aleksic-capital-dev-db-1`).

## Odloženo za infra fazu (obavezno prije produkcije)
- **HSTS i HTTPS preusmjerenje** na edge-u (Caddy), ne u aplikaciji; aplikacija namjerno ne šalje HSTS. `upgrade-insecure-requests` takođe na edge-u.
- **`AC_ALLOW_LOCAL_SMTP` se NE SMIJE postavljati u stvarnoj produkcionoj konfiguraciji** (ni u compose-u, ni u secret-ima). Važi samo uz localhost/127.0.0.1 `BETTER_AUTH_URL`, ali ipak ne ulazi u produkciju. Start-guard zahtijeva pravi `SMTP_HOST`.
- `BETTER_AUTH_URL` = tačan javni origin; `www` ↔ apex 301 na edge-u (plan §15.E).
- Aplikacija dostupna samo preko Caddy-ja svog sajta; na mreži samo Caddy i `db`; `TRUSTED_PROXIES` ispravno; reverse proxy PREPISUJE `X-Forwarded-For`.
- **Caddy `request_body { max_size }`** kao drugi sloj ispred aplikacije (JSON/auth rute su u aplikaciji ograničene na 32 KB, upload fotografije na 15 MB; npr. `max_size 16MB` globalno, a za `/api/auth/*`, `/api/password/*`, `/api/invitations/*` 64KB), plus `read_body`/`read_header` timeouti u `servers`. Aplikacijski limiter (`src/lib/server/read-body.ts`) ostaje primarni sloj.
- Caddy serviranje `/media`, read-only FS, secrets, backup i off-site backup, CI/CD, nadzor.
- Memorijski limit kontejnera: preliminarno ≥ 1 GiB (vidi izvještaj faze 8), potvrditi mjerenjem na Linuxu.
- Produkcioni SMTP (SPF/DKIM za `MAIL_FROM`).
- Nadogradnja `drizzle-kit` (dev alat, 4 umjerene dev ranjivosti kroz esbuild) kao zaseban korak.

## Ručne provjere koje čekaju
- iPhone: upload iz Photos i iz Files (pending manual verification).
- Pravi mejl kroz produkcioni SMTP (pozivnica, reset).
