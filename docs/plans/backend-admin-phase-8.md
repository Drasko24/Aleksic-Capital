# Faza 8: hardening i regresija (izvještaj)

Grana `backend`, samo DEV. Bez pusha, mergea, deploymenta i OVH pristupa. Sirovi izlazi: `docs/plans/raw/phase-8-*`.

## Stavke prije faze 8
1. **AC_ALLOW_LOCAL_SMTP**: važi samo kad parsirani host `BETTER_AUTH_URL` (`new URL().hostname`) je `localhost` ili `127.0.0.1`; inače se ignoriše. Testovi: `tests/auth/mail.test.ts` (8 nelokalnih/trik URL-ova, npr. `localhost.evil.me`, `localhost@evil.me`) i na stvarnom `next start` (ignorisano → proces staje; localhost → starta).
2. **Reset lozinke, test po stavci**
   - hash tokena u bazi, rok 30 min: `team-reset.test.ts` „zahtjev…“, „istekao token“
   - jednokratan, konkurentno 8 paralelnih: `team-reset.test.ts` „konkurentno“
   - isti tekst/status/zaglavlja/tijelo + vrijeme: `team-http.test.ts` (20+20 naizmjeničnih uzoraka; medijan 10.3 vs 9.7 ms, prag 50 ms)
   - limit po mejlu (4. = 429) i po IP-u (10/15 min zahtjev, 20/15 min izvršenje): `team-http.test.ts`
   - brisanje svih sesija, atomičnost/rollback, kompatibilnost sa Better Auth prijavom: `team-reset.test.ts`
   - HIBP i pravila lozinke: `team-reset.test.ts` „politika lozinki“
   - audit bez tokena: `team-reset.test.ts` „audit bez tajni“, `team-http.test.ts` stranica audita
   - **Nađeno i popravljeno:** originalni Better Auth `/reset-password` je radio kad postoji `verification` red (200). Sada hook vraća 404 za `/request-password-reset`, `/forget-password`, `/reset-password*`; test `team-http.test.ts`.

## Faza 8: urađeno
- Audit: čitljivi nazivi za sve `property.*` i `auth.sessions.revoked` (`audit-labels.ts`, test da svaki `AuditAction` ima naziv).
- „Deaktiviraj“ je u istoj liniji (≥768 px potvrđeno mjerenjem, `raw/phase-8-admin-screens.txt`; na telefonu se prelama kontrolisano).
- Security zaglavlja i CSP (`src/lib/security-headers.ts`, `next.config.ts`, `proxy.ts`):
  - svi odgovori: nosniff, Referrer-Policy, X-Frame-Options DENY, Permissions-Policy, COOP, CORP. **HSTS nije ovdje** (edge, vidi handoff).
  - javni dio: `script-src 'self' 'unsafe-inline'`. Obrazloženje: Next ubacuje inline bootstrap skripte različite po stranici; nonce traži dinamičko renderovanje svake stranice (razbija statičke stranice i keš), heš nije moguć. Ublažavanja: `object-src 'none'`, `base-uri`, `form-action`, `frame-ancestors 'none'`, `connect-src 'self'`.
  - admin: nonce po zahtjevu + heš theme skripte, bez `unsafe-inline` za skripte.
  - `style-src 'self'` + `style-src-attr 'unsafe-inline'` (next/image ispisuje `style` atribute). **Ovo je uhvaćeno u pravom browseru**: prva verzija je lomila logo i slike; ispravljeno.
  - zod JIT isključen u `property-input.ts` (probni `new Function` je bio CSP prekršaj na formi).
  - načini renderovanja ruta nepromijenjeni (`raw/phase-8-build-no-db.txt` vs ranije tabele); javne statičke stranice i dalje keširane (`security-headers.test.ts`).
- `readLimitedBody`: limit stvarno primljenih bajtova bez obzira na Content-Length. Test je našao bug: timeout je vraćao okrnjeno tijelo; ispravljeno.
- Caddy `tls internal` test obavezan (bez `CI` uslova, bez preskakanja): 7/7.
- Migration chain test (`tests/db/migration-chain.test.ts`) na privremenim bazama.
- `docs/admin-uputstvo.md`, `docs/handoff.md`.

## Mjerenja memorije (macOS arm64, Sharp concurrency 1; `raw/phase-8-memory.txt`)
- Jedan upload 8000×6250 (50 MP): svjež start 221 MB, poslije zagrijavanja 228 MB, **vrh 453 MB (priraštaj 225 MB)**, 1.0 s obrade, 3 s poslije 453 MB (alokator ne vraća memoriju).
- 5 serija (2×50 MP slijedno + 5×12 MP paralelno), RSS u mirovanju: 448 → 471 → 454 → 499 → 505 MB; rast serija 1→5 = 57 MB, plato, bez monotonog curenja; vrh tokom serija 741 MB; svi 201.
- **Preliminarna preporuka: limit app kontejnera 1 GiB (≥1.35× izmjerenog vrha 741 MB), alarm na 800 MB.** Mjereno na macOS-u; potvrditi na Linuxu/glibc u infra fazi. Testni JPEG je glatka naduvana fotografija (3.9 MB), pravi 50 MP snimci imaju isti broj piksela pa isto dekodiranje.
- Konkurentni `orphans.mjs --delete`: 44 pokretanja dok traju 3 uploada od 50 MP: sva 3 uploada 201, 0 fajlova aktivnog uploada obrisano, planirani stari orphan obrisan (dokaz da skripta briše), dry-run poslije: „Redovi u bazi bez fajlova: 0“. Zaštita počiva na `min-age ≥ 5 min` (> trajanje obrade) i ponovnoj provjeri u bazi.

## Vizuelna regresija
- Javni sajt, baseline = build commita `47eb193` (zadnji fixture build prije faze 3) vs trenutni build, 6 oglednih stranica × 320/390/768/1024/1440/1920 = 36 snimaka, **sa uključenim CSP-om**: 0 px razlike izvan fotografija, broj elemenata/slika/linkova/visina/hash teksta identični (`raw/phase-8-pixeldiff.txt`, `raw/phase-8-screens/`).
- Admin: 7 stranica × 6 širina, bez horizontalnog preliva ni na 320 px; pregledani snimci tim/audit/uređivanje.

## Provjere (PASS/PARTIAL/BLOCKED) i dokaz
| Kriterijum | Status | Dokaz | Preostali rizik |
|---|---|---|---|
| Reset lozinke (konkurentnost, atomičnost, rollback, BA kompatibilnost, BA endpoint nedostupan, timing višestruki uzorci) | PASS | gore | timing mjeren lokalno; produkcioni SMTP ne mjeren |
| SMTP guard, parsiranje URL-a | PASS | `mail.test.ts` | zabrana varijable u produkciji upisana u handoff; mora se sprovesti u infra fazi |
| Migration chain prazna baza + upgrade, 0002/0003, zaostale tabele, seed, PUBLIC grantovi, DDL zabrana, audit | PASS | `migration-chain.test.ts` 4/4 | upgrade testiran samo sa stanja 0002 |
| Izolacija DEV/TEST/E2E baza, Data Cache između baza | PASS (ranije validni dokazi, ponovo pokrenuto u punom db runu) | `guard.test.ts`, `privileges.test.ts`, `admin-http.test.ts` „izolacija Data Cache-a“ | – |
| Invalidacija keša nakon mutacija, publication gate, matrica autorizacije | PASS | `admin-http`, `photos-http`, `access-matrix` | – |
| Caddy TLS internal bez preskakanja | PASS | 7/7, `env -u CI` | traži Docker sliku `caddy:2-alpine` |
| Limit primljenih bajtova nezavisno od Content-Length | PASS | `read-body.test.ts` 4/4, `photos-http` (411 bez CL, 413) | HTTP/1.1 framing ionako sprječava lažni CL; ovo je dodatni sloj |
| RSS 50 MP + serije | PARTIAL | `phase-8-memory.txt` | macOS, ne Linux kontejner; limit je preliminaran |
| CSP ne lomi hydration/keš/statiku/javni sajt | PASS | `security-headers.test.ts` 18/18, `e2e/security.spec.ts` (javni i admin, 1440+390, bez prekršaja i hydration grešaka), pixel-diff 0 | javni dio ima `unsafe-inline` za skripte (obrazloženo) |
| Dependency ranjivosti | PARTIAL | `phase-8-npm-audit-*.txt`: 4 umjerene, sve `drizzle-kit → esbuild` (dev alat, dev-server propust, ne ulazi u runtime) | bez `audit fix`; nadogradnja drizzle-kit kao zaseban korak |
| Secrets u tracked fajlovima, logovima, izvještajima | PASS | `phase-8-secrets-scan.txt` (obrasci; stvarni `.env` nije čitan) | skeniranje je po obrascima, ne po stvarnim vrijednostima |
| `next build` bez baze | PASS | `phase-8-build-no-db.txt` exit 0 | – |
| Git status čist poslije testova | PASS | vidi dolje | – |
| iPhone Photos/Files | **pending manual verification** | – | – |

## Rezultati testova
- `eslint .` + `tsc --noEmit`: exit 0 (`phase-8-static.txt`).
- `vitest run`: 95/95 (`phase-8-unit.txt`).
- `vitest.db`: 369/369, 0 preskočenih, 32 fajla (`phase-8-test-db.txt`).
- Playwright `--reporter=line`: puni prolaz imao 73 prošla + 2 pala (moj prestrog uslov u `security.spec.ts`), 6 preskočenih (`admin.spec.ts` namjerno samo u desktop projektu) (`phase-8-playwright.txt`). Poslije ispravke testa (i zod JIT ispravke koju je spec otkrio) ponovljen prolaz: **75 prošlo, 6 preskočeno, 0 palo** (`phase-8-playwright-security-rerun.txt`). Poslije toga ponovo: unit 95/95, lint, `admin-http` + `admin-properties` 62/62. Puni db run prethodi zod ispravci.
- Preskočeni testovi: 6 × `admin.spec.ts` u `mobile` projektu (`test.skip` jer koristi vlastite viewporte; pokriven u `mobile-flow`).

## Odvojeno
- **Produkcioni blokeri:** infra faza (HSTS/HTTPS na edge-u, mreža samo Caddy+db, secrets, backup, pravi SMTP sa SPF/DKIM, zabrana `AC_ALLOW_LOCAL_SMTP`).
- **Ručne provjere:** iPhone upload (Photos/Files); stvarni mejl kroz produkcioni SMTP.
- **Infrastrukturne obaveze:** vidi `docs/handoff.md` (limit memorije ≥1 GiB potvrditi na Linuxu, `/media` kroz Caddy, `www`↔apex).
- **Neblokirajuća buduća unapređenja:** nonce/hash CSP za javni dio (traži promjenu renderovanja), per-token limit na resetu, nadogradnja drizzle-kit, uklanjanje starih `deactivateUser/activateUser` iz `auth-internal.ts`, Linux mjerenje memorije.

## Ograničenja
- Puni DB run (369) je izvršen prije zod ispravke; poslije su ponovljeni samo admin DB testovi (62), unit i Playwright.
- Testni JPEG od 50 MP je sintetički (uvećana prava fotografija).
