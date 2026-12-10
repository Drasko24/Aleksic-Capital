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
npm run auth:create-owner -- --reset-password   # izlaz u nuždi (vidi ispod)
npm run lint && npm run typecheck
npm test                      # vitest (jedinični)
npx vitest run -c vitest.db.config.ts   # DB/HTTP/auth testovi (traže db:up, Docker slika caddy:2-alpine)
npx playwright test --reporter=line     # e2e (zasebna baza aleksic_capital_e2e)
npm run photos:orphans        # izvještaj o siročadi (dry-run); --delete uz --min-age-minutes>=5
npm run build                 # radi i bez baze
npm run start:lan             # prod build na 0.0.0.0 za telefon (nakon npm run build); LAN_IP=192.168.x.x ili autodetekcija
```
Testovi prave i brišu privremene baze `aleksic_capital_chain_test` i `aleksic_capital_upg_test` kroz `docker exec` (kontejner `aleksic-capital-dev-db-1`).

## Ručno testiranje: `start:lan`, ne `dev:lan`
Ručno testiranje (računar i telefon) radi se na **`npm run build && npm run start:lan`**, tj. na produkcijskom buildu, jer dev server ponaša drugačije (npr. React Strict Mode, dev overlay). `dev:lan` je samo za razvoj. `start:lan` ima iste zaštite kao `dev:lan`: prihvata samo privatnu IPv4 adresu (`LAN_IP` ili autodetekcija), `BETTER_AUTH_URL` i `BETTER_AUTH_TRUSTED_ORIGINS` postavlja samo na `localhost:<port>` i `http://<LAN_IP>:<port>`, a Origin provjere i pravila kolačića se ne slabe. Start-guard izuzeci (`AC_ALLOW_NO_TRUSTED_PROXIES`, `AC_ALLOW_LOCAL_SMTP`) važe samo uz localhost ili privatni LAN IPv4 literal u `BETTER_AUTH_URL`; domena ih nikad ne aktivira. Nije produkcijski način rada: nema HTTPS-a ni reverse proxyja, pa je rate limit na zajedničkom bucketu.

## Izlaz u nuždi: reset lozinke kad je reset mejl blokiran limitom
Ako vlasnik ne može dobiti reset mejl (limit po mejlu, SMTP problem), neko sa pristupom serveru pokrene u interaktivnom terminalu `npm run auth:create-owner -- --reset-password`. Traži email naloga i novu lozinku (bez ehoa, samo TTY; lozinka nikad kroz argumente, env ni pipe), primjenjuje politiku lozinki, **briše sve sesije tog naloga** i upisuje audit zapis `auth.password.reset` (`via: cli`, bez lozinke). Test: `tests/auth/reset-password-cli.test.ts`.

## Odloženo za infra fazu (obavezno prije produkcije)
- **HSTS i HTTPS preusmjerenje** na edge-u (Caddy), ne u aplikaciji; aplikacija namjerno ne šalje HSTS. `upgrade-insecure-requests` takođe na edge-u.
- **`AC_ALLOW_LOCAL_SMTP` se NE SMIJE postavljati u stvarnoj produkcionoj konfiguraciji** (ni u compose-u, ni u secret-ima). Važi samo uz localhost/127.0.0.1 `BETTER_AUTH_URL`, ali ipak ne ulazi u produkciju. Start-guard zahtijeva pravi `SMTP_HOST`.
- `BETTER_AUTH_URL` = tačan javni origin; `www` ↔ apex 301 na edge-u (plan §15.E).
- **OBAVEZAN infrastrukturni kriterijum: aplikacija NIJE direktno dostupna klijentima.** Aplikacija sluša samo na internoj mreži; na toj mreži su samo Caddy i `db`; reverse proxy PREPISUJE (ne dodaje) `X-Forwarded-For`. `TRUSTED_PROXIES` (obavezan u produkciji, start-guard odbija start bez njega) NE zamjenjuje mrežnu izolaciju: ko može direktno doći do aplikacije, može lažirati `X-Forwarded-For` i zaobići limite po IP-u. Provjera prije puštanja: sa javne mreže port aplikacije nije otvoren, a zahtjev sa lažnim `X-Forwarded-For` kroz Caddy ne mijenja IP koji aplikacija vidi.
- **Produkcioni image bez razvojnih paketa (uslov prihvatanja `npm audit` rizika, nalaz 11):** `npm audit --omit=dev` prijavljuje 4 umjerene ranjivosti (`esbuild <=0.24.2` kroz `drizzle-kit → @esbuild-kit/*`), a `better-auth` povlači `drizzle-kit`/`vitest`, pa ih `--omit=dev` ne izbacuje iz `node_modules`. Rizik je prihvaćen SAMO uz dokaz da ti paketi nisu u produkcionom image-u: image se gradi iz Next `output: 'standalone'` (ili `npm ci --omit=dev` + `npm prune`), a CI korak provjerava da u image-u ne postoje `node_modules/esbuild`, `node_modules/@esbuild-kit`, `node_modules/drizzle-kit` i `node_modules/vitest` (npr. `docker run --rm <image> sh -c '! ls node_modules/@esbuild-kit node_modules/esbuild node_modules/drizzle-kit 2>/dev/null'`). Ako se ne može dokazati, nadograditi `drizzle-kit` (zaseban korak).
- **Provjera zaostalih tabela (nalaz 12):** u dev i drugim bazama izvršiti `SELECT tablename FROM pg_tables WHERE schemaname='public'` i uporediti sa migracijama (npr. zaostala `phase0_denied`); test baza se čisti u `tests/global-setup.ts`, a `tests/db/stray-tables.test.ts` pada ako postoji tabela van šeme. Dev baza u ovoj sesiji nije dirana.
- **Caddy `request_body { max_size }`** kao drugi sloj ispred aplikacije (JSON/auth rute su u aplikaciji ograničene na 32 KB, upload fotografije na 15 MB; npr. `max_size 16MB` globalno, a za `/api/auth/*`, `/api/password/*`, `/api/invitations/*` 64KB), plus `read_body`/`read_header` timeouti u `servers`. Aplikacijski limiter (`src/lib/server/read-body.ts`) ostaje primarni sloj.
- **`.next/cache` MORA biti tmpfs (ne volume)** u app kontejneru, da restart garantovano briše Data Cache. Skripte `import:stanovi` i `archive:demo` pišu direktno u bazu i ne mogu istaći Next keš (`revalidateTag` radi samo unutar Next procesa); u produkciji je pravilo poslije njih: restart app kontejnera. Lokalno: `npm run cache:clear` + restart servera. Bez ovoga javni katalog može prikazivati stari sadržaj.
- **`SITE_INDEXABLE=true`** (i pri buildu i pri pokretanju) je jedini način da sajt postane indeksiran; podrazumijevano je `noindex` (odvojeno od demo moda).
- Caddy serviranje `/media`, read-only FS, secrets, backup i off-site backup, CI/CD, nadzor.
- Memorijski limit kontejnera: preliminarno ≥ 1 GiB (vidi izvještaj faze 8), potvrditi mjerenjem na Linuxu.
- Produkcioni SMTP (SPF/DKIM za `MAIL_FROM`).
- Nadogradnja `drizzle-kit` (dev alat, 4 umjerene dev ranjivosti kroz esbuild) kao zaseban korak; do tada vrijedi uslov o produkcionom image-u iznad.

## Ručne provjere koje čekaju
- iPhone: upload iz Photos i iz Files (pending manual verification).
- Pravi mejl kroz produkcioni SMTP (pozivnica, reset).
