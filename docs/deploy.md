# Deploy: Aleksic Capital na OVH server

Kratko uputstvo za vlasnika projekta. Ugovor sa serverom je u infra repou (`docs/site-contract.md`, `docs/new-site.md`, `RUNBOOK.md`); ovdje je samo ono što je specifično za ovaj sajt. Obrazac je SportskaElegancija (SE). Ništa ovdje nije izvršeno na stvarnom serveru: ovo je spisak koraka.

Oznake: `[Mac]` na tvom računaru, `[server]` na OVH-u. `P` je skraćenica za komandu sajta:
```bash
P="docker compose -p aleksic-capital --project-directory /srv/sites/aleksic-capital -f /srv/sites/aleksic-capital/bundle/compose.yml --env-file /srv/sites/aleksic-capital/state/image.env"
```
(koristi se uz `sudo`, kao i kod SE; `state/image.env` postoji tek poslije prvog deploy-a).

## 1. GitHub (repo `Drasko24/Aleksic-Capital`)
Environment **`production`** (Settings → Environments):

| Vrsta | Ime | Vrijednost |
|---|---|---|
| secret | `DEPLOY_SSH_KEY` | privatni ključ `ci-aleksic-capital` (novi ed25519, ne koristi SE ključ) |
| secret | `DEPLOY_KNOWN_HOSTS` | isti red(ovi) kao u SE repou (host ključ servera je isti za sve sajtove) |
| variable | `DEPLOY_HOST` | isto kao u SE repou |

Ograniči environment `production` na granu `main` (Deployment branches) i zaštiti `main`. Napomena: workflow `deploy.yml` koristi `environment: production`. Ako plan privatnog repoa ne podržava environments, secrets i variable idu na nivo repoa, a zaštita ostaje u uslovima `if` (samo `main`).

## 2. Server (jednokratno, prije prvog deploy-a)
Prema infra `docs/new-site.md` (koraci 4–9, 13) i `RUNBOOK.md` korak 2:

| Putanja | Vlasnik | Prava | Napomena |
|---|---|---|---|
| `/srv/sites/aleksic-capital/` | root | 0755 | `bundle/` i `state/` u njemu |
| `/srv/sites/aleksic-capital/.env` | root:root | **0600** | ključevi ispod |
| `/data/sites/aleksic-capital/uploads/` | **1000:1000** | 0755 | UID `node` iz image-a; web (Caddy bez capabilities) čita kao „ostali“, pa **ne 0750** |
| `/data/sites/aleksic-capital/import/` | 1000:1000 | 0755 | samo za uvoz stanova (korak 6), privremeno |
| `/etc/site-deploy/aleksic-capital.conf` | root:root | 0644 | kopija `infra/sites/aleksic-capital.conf` |
| `/srv/edge/sites/aleksic-capital.caddy` | root:root | 0644 | iz `infra/edge/sites/`, `reverse_proxy aleksic-capital-web:80` |

- **Podmreža:** `172.30.2.0/24` je već rezervisana u `site-contract.md`; `deploy/compose.yml` je koristi (`172.30.2.0/25` internal, `172.30.2.128/25` egress, web `172.30.2.10`).
- **`authorized_keys`:** u `/etc/ssh/authorized_keys/deploy` dodaj **novi red** (postojeći SE red ne diraj):
  `restrict,command="/usr/local/sbin/deploy-gate aleksic-capital" ssh-ed25519 AAAA… ci-aleksic-capital`
- **GHCR:** token za povlačenje (`read:packages`) ističe **24.02.2027.** Provjeri da već radi i za **novi paket** `ghcr.io/drasko24/aleksic-capital` (nastaje pri prvom pushu): poslije prvog builda `sudo docker pull ghcr.io/drasko24/aleksic-capital:<sha>` sa servera. Ako ne uspije, paket je privatan i token nema pristup: proslijedi paketu pristup ili ponovi RUNBOOK korak 12.
- **`.env` ključevi** (samo imena; vrijednosti ne idu u git, vidi `.env.example`, odjeljak PRODUKCIJA):
  `POSTGRES_PASSWORD`, `AC_OWNER_PASSWORD`, `AC_APP_PASSWORD`, `DATABASE_URL` (`ac_app`, host `db`), `MIGRATE_DATABASE_URL` (`ac_owner`), `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `BETTER_AUTH_TRUSTED_ORIGINS`, `AUDIT_VIEWER_EMAIL`, `TRUSTED_PROXIES=172.30.2.10,172.30.0.10`, `UPLOADS_DIR=/app/uploads`, `HIBP_ENABLED`, `SITE_INDEXABLE`, `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_PORT=587`, `SMTP_SECURE=false`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM=Aleksic Capital <no-reply@aleksiccapital.me>`, `MAIL_REPLY_TO`.
  Lozinke baze samo slova i cifre (`openssl rand -hex 24`). **Ne postavljaj** `AC_ALLOW_LOCAL_SMTP` ni `AC_ALLOW_NO_TRUSTED_PROXIES`.
  Na beta: `BETTER_AUTH_URL=https://beta.aleksiccapital.me`, `SITE_INDEXABLE=false`.
- **Brevo:** domen `aleksiccapital.me` treba SPF/DKIM prije prve prave poruke; bez toga reset i pozivnice završavaju u spamu.

## 3. Bundle se instalira RUČNO (prije merge-a koji mijenja `deploy/`)
`site-deploy` prekida deploy ako hash `bundle/` na serveru nije jednak labeli image-a. Zato **prije** merge-a u `main` koji dira `deploy/` (a i prije prvog deploy-a):
```bash
# [Mac], iz commita koji će biti u main
git archive --format=tar <sha>:deploy | ssh petar@<server> 'cat > ~/bundle.tar'
# [server]
B=/srv/sites/aleksic-capital/bundle
sudo find "$B" -mindepth 1 -delete && sudo tar -x --no-same-owner -C "$B" -f ~/bundle.tar && rm ~/bundle.tar
```
Provjera: na checkoutu tog commita `sh tests/deploy/bundle-hash.sh deploy` daje isti hash kao labela `deploy.bundle-sha256` image-a (CI je računa nad `git archive <sha>:deploy`, bez `.DS_Store`). Promjene `deploy/` moraju raditi i sa **prethodnim** image-om (rollback koristi novi bundle).

## 4. Prvi deploy na beta
1. Edge site fajl sa `beta.aleksiccapital.me` i `X-Robots-Tag: noindex` (infra repo, `new-site.md` korak 6); DNS A zapis, sivi oblak. Provjera: `curl -sI https://beta.aleksiccapital.me` daje 502.
2. Provjeri **SE** (prije svega ostalog): `curl -sI https://<SE domen>/health` = 200.
3. Bundle (korak 3), `.env`, folderi (korak 2).
4. Merge u `main`: `deploy.yml` pokreće `ci`, pa builda, skenira, pusha i zove `deploy <sha>`. Prati job; `site-deploy` radi pre-deploy dump, migraciju i health kroz edge.
5. Provjeri **SE** ponovo.
6. `curl -s https://beta.aleksiccapital.me/health` = `ok`.

## 5. Prvi vlasnik (create-owner)
Interaktivno (traži TTY, lozinka se ne prima kroz pipe):
```bash
# [server]
sudo $P exec app node scripts/create-owner.mjs
```
Izlaz u nuždi (reset lozinke kad mejl ne radi): `sudo $P exec app node scripts/create-owner.mjs --reset-password`.

## 6. Uvoz stanova
Sirovi folderi (`STAN1`…`STAN9`, fotografije) su van gita (`docs/assets/raw/STANOVI/`).
```bash
# [Mac]
scp -r docs/assets/raw/STANOVI/. petar@<server>:~/stanovi-import/
# [server]
sudo cp -r ~/stanovi-import/. /data/sites/aleksic-capital/import/
sudo chown -R 1000:1000 /data/sites/aleksic-capital/import && sudo chmod -R a+rX /data/sites/aleksic-capital/import
sudo $P --profile import run --rm import              # dry-run: ništa se ne upisuje, pregledaj izlaz
sudo $P --profile import run --rm import --apply       # upis
sudo $P restart app                                    # OBAVEZNO: uvoz piše u bazu mimo Next-a, pa restart briše Data Cache
sudo rm -rf /data/sites/aleksic-capital/import/* ~/stanovi-import
```
Zatim u admin panelu provjeri oglase i fotografije.

## 7. Namjerni test rollback-a
Poslije drugog deploy-a (potreban je stariji SHA koji je prošao deploy): GitHub → Actions → `deploy` → Run workflow (grana `main`), `sha` = stariji puni SHA. Očekivano: `site-deploy` vrati stari image, `/health` = `ok`. Pokreni deploy najnovijeg SHA-a nazad. Poslije svakog koraka provjeri da **SE** i dalje radi.

## 8. Lansiranje (apex)
1. Edge fajl: dodaj `aleksiccapital.me` i `www.aleksiccapital.me` (www → apex, 301), **ukloni** `X-Robots-Tag: noindex`.
2. `infra/sites/aleksic-capital.conf`: `HEALTH_HOST=aleksiccapital.me` (u repou i u `/etc/site-deploy/`).
3. Server `.env`: `BETTER_AUTH_URL=https://aleksiccapital.me`, `SITE_INDEXABLE=true`; `sudo $P up -d app` (nova okolina traži recreate).
4. DNS za apex i www; provjeri HTTPS, `/health`, prijavu u admin i pozivnicu/reset mejl.
5. Image je izgrađen sa `NEXT_PUBLIC_SITE_URL=https://aleksiccapital.me` (canonical i sitemap su već za apex).

## Podsjetnik: backup van servera
`site-deploy` pravi `pg_dump` na istom serveru (`/data/backups/aleksic-capital/`, zadnjih 10). To **nije backup**. Prije lansiranja (i prije pravih podataka klijenta) postavi kopiju baze **i** `uploads/` van servera; bez toga gubitak diska znači gubitak oglasa i fotografija.

## Lokalna provjera prije merge-a
- `npm run lint && npm run typecheck && npm test && npm run test:db`
- `bash tests/deploy/simulate.sh` (Docker; gradi image, podiže edge → web → app → db sa lažnim tajnama, na kraju sve briše)
- `actionlint .github/workflows/*.yml`
