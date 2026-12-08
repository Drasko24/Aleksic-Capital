# Faza 4: autentifikacija i autorizacija, izvještaj (bez 2FA)

## Prije faze: korekcije faze 3 (commit po stavci)
1. **Reprodukcija 404** (`raw/phase-4-repro-404.txt`). Isti `.next`, test baza (slug X ne postoji) pa dev baza (X je sold):
   - Prije ispravke: test baza 404, zatim dev baza 404, i dalje 404 čak i poslije brisanja `fetch-cache`.
   - Hipoteza (Data Cache jedne baze služi drugu) nije bila cijela istina: 404 stranica se zapisuje u **Full Route Cache na disku** (`.next/server/route-cache/APP_PAGE/.../nekretnine/<slug>.html`, `status:404`) i preživljava restart i promjenu baze; jedino je njeno brisanje pomoglo.
   - Poslije ispravke (detalj `force-dynamic`, ključevi sa identitetom baze): test baza 404, dev baza 200, nijedan route-cache zapis za X.
   Ovo vjerovatno objašnjava i „neobjašnjen pad“ iz faze 3 (sold detalj 404), ali to je zaključak iz ponašanja, ne dokazan odvojeno.
2. **Izolacija.** HTTP testovi i Playwright koriste zaseban `distDir` (`NEXT_DIST_DIR`: `.next-test`, `.next-e2e`) i nikad ne dijele keš sa dev serverom; Playwright više ne koristi `reuseExistingServer`. Ključevi keširanih funkcija sadrže `cacheNamespace()` = SHA-256 (host, port, ime baze, **OID baze**), bez credentials; unit test pokriva razlikovanje imena, porta, hosta i OID-a (instance sa istim imenom). Ograničenje: HTTP test ne dokazuje odvojeno da bi sam namespace spriječio miješanje (route-cache je bio dovoljan uzrok); namespace je dodatna zaštita sa unit testom.
3. **Test oporavka** (`public-http.test.ts`): published → archived (404) → published → prvi zahtjev 200, na `next start`; prošao bez promjene invalidacije (detalj je sada `force-dynamic`, pa 404 zavisi samo od Data Cache-a pokrivenog tagom `catalog` i tagom oglasa).
4. **Test helper**: produkcijski build bez `AC_TEST_HELPERS`/`AC_TEST_TOKEN` vraća 404 (bez tokena, sa „pogođenim“ tokenom i sa praznim). U plan upisano: ruta se uklanja u fazi 5.

Kriterijumi prihvatanja korekcija su zadovoljeni, pa STOP prije faze 4 nije bio potreban.

## Isporučeno (faza 4)
- `src/lib/server/auth.ts`: Better Auth 1.7.28, `disableSignUp`, `role` i `banned` kao `input:false`, `cookiePrefix: ac`, HttpOnly, SameSite=Lax, Secure kad je `BETTER_AUTH_URL` https; sesija 24 h sa `disableSessionRefresh` i `cookieCache` isključenim; rate limit u bazi; hookovi za email limit, politiku lozinki, SMTP provjeru, forsiran `revokeOtherSessions` pri promjeni lozinke i audit.
- `auth-internal.ts`: jedino mjesto sa internim API-jem (`createCredentialUser` sa kompenzacijom, `revokeUserSessions`, `deactivateUser`, `activateUser`, `deleteSessionByToken`).
- `authz.ts`: `getStaff` (odbija banned, nepoznatu ulogu i sesiju stariju od 24 h po `createdAt`, i briše je), `requireAdmin/requireOwner`, `adminRoute/ownerRoute` (Origin + sesija + `no-store`), `adminAction/ownerAction`.
- `src/lib/access.ts`: registar nivoa (`public|admin|owner|self`) za svaku rutu i Server Action.
- `client-ip.ts` + `app/api/auth/[...all]/route.ts`; `password-policy.ts` (HIBP, fail-closed); `rate-limit.ts`; `audit.ts`; `mail.ts`.
- Stranice: `/prijava`, `/admin` (admin), `/admin/tim` (owner; admin dobija 404), probna `POST /api/admin/photos` (zaštićena, 501), `signOutAction`.
- `src/proxy.ts` (samo UX redirect, matcher `/admin/:path*`), `scripts/create-owner.ts` (`npm run auth:create-owner`, samo TTY), `scripts/verify-hibp.ts` (`npm run verify:hibp`).

## Dokazi po zahtjevima
| Zahtjev | Dokaz |
|---|---|
| Matrica nivo × stranice/Handleri/Actions; nova ruta bez nivoa obara test | `access-matrix.test.ts` (35): otkrivanje iz fajl-sistema + stvarno izvršavanje za 6 aktera (gost, falsifikovan kolačić, deaktiviran, istekao, admin, owner) na `next start`; akcije sa probom „izvršena ⇔ sesija ugašena“. **Mutacioni test** (`raw/phase-4-matrix-mutation.txt`): uklonjen `requireAdmin()` sa `/admin` i dodata neregistrovana ruta → 4 testa pala (ruta bez nivoa, stranica puštena gostu, proxy-nije-autorizacija). |
| Role nikad iz ulaza | `auth-internal.test.ts`: update-user sa `role/banned` ne mijenja ništa; `access-matrix`: zaglavlja `x-role` ne daju ulogu, promjena u bazi djeluje odmah. |
| `disableSignUp` + `internalAdapter` (pada pri promjeni API-ja) | Test zakucane verzije i postojanja svake korištene funkcije, kraj-na-kraj putanja hash→prijava; sign-up odbijen preko handlera i server API-ja. |
| Atomično kreiranje | Pad `linkAccount` → korisnik obrisan; pad i kompenzacije → poruka o ručnom čišćenju; duplikat/slab/neispravan bez ostataka. |
| 24 h apsolutno; aktivnost ne produžava | `sessions.test.ts`: `expiresAt`/`createdAt` nepromijenjeni poslije 5 provjera na sesiji „starosti 23 h“; granica 24 h−1 s važi, 24 h ne; sesija stara 25 h odbijena i obrisana uprkos budućem `expiresAt`. |
| Promjena/reset lozinke i deaktivacija opozivaju sesije | Promjena: ostale sesije odjavljene a trenutna važi (klijent ne šalje `revokeOtherSessions`, server ga forsira; **taj test je otkrio da prvobitni hook nije djelovao**, ispravljeno vraćanjem izmijenjenog konteksta); reset: sve sesije, token jednokratan; deaktivacija: sesije obrisane, prijava 403. |
| Rate limit po putanji i po emailu u bazi | `rate-limit.test.ts` (8): 6. prijava 429 po IP-u; 11. po emailu sa različitih IP-ova; ključ je hash; atomičnost 25 paralelnih poziva = tačno 5 dozvoljenih; brojač čitan iz `rate_limit`. |
| HIBP mokovan | Kompromitovana, čista, timeout, nedostupnost (mreža i 5xx), neispravan odgovor (4 oblika), isključen režim; kroz stvarne tokove (kreiranje, promjena, reset). Stvaran poziv odvojeno: `raw/phase-4-hibp-real.txt` (`password` odbijena, nasumična prolazi, timeout 1 ms zatvara). |
| Origin na Route Handlerima | Lažni, `null`, sufiks-domen, drugi port, bez Origin-a: 403 prije sesije. |
| Secure kolačić i `TRUSTED_PROXIES` kroz Caddy `tls internal` | `caddy-tls.test.ts` (Docker `caddy:2-alpine`, samo lokalno): TLS 1.2/1.3, `__Secure-ac.session_token` sa Secure/HttpOnly/SameSite=Lax/Path=/, sesija otvara `/admin` preko HTTPS-a; falsifikovani `X-Forwarded-For`/`X-Real-IP`/`x-ac-client-ip` ne postaju IP; 6. pokušaj 429 uprkos rotiranju lažne adrese. Bez Docker slike test se preskače uz upozorenje. |
| `TRUSTED_PROXIES`: falsifikovana zaglavlja iz nepouzdanog izvora | `client-ip.test.ts` (unit) i `client-ip-http.test.ts` (6, na `next start`): bez konfiguracije jedan zajednički bucket; sa konfiguracijom prvi nepouzdani s desna; `x-ac-client-ip` izvana se prepisuje. |
| `proxy.ts` ne hvata upload rutu | `proxy.test.ts` (7) sa `unstable_doesMiddlewareMatch`: `/api/admin/photos` (+ varijante) i cijeli `/api/admin` van matchera; matcher je jedna uska lista. |
| Audit bez lozinki, tokena, emailova | Poslije punog toka (prijava, neuspjela prijava, promjena, reset, odjava, deaktivacija) JSON dump audit reda ne sadrži nijednu lozinku, token reset-a, vrijednost kolačića, email ni domen; `sanitizeDetails` odbacuje po imenu i po obliku vrijednosti; `ac_app` ne može UPDATE/DELETE. |

## Provjere koje su stvarno izvršene
- `eslint .` i `tsc --noEmit`: 0 grešaka (`raw/phase-4-static.txt`).
- `vitest run`: 62/62 (`raw/phase-4-unit.txt`).
- `vitest --config vitest.db.config.ts`: 164/164 u 19 fajlova (`raw/phase-4-test-db.txt`).
- `next build` uz zaustavljen db kontejner: exit 0; `/admin`, `/prijava`, `/api/auth`, `/api/admin/photos` dinamični, `Proxy (Middleware)` aktivan (`raw/phase-4-build-no-db.txt`).
- Playwright jednom na kraju: 36/36 (`raw/phase-4-playwright.txt`). Prvi pokušaj je pao 2/36 jer e2e server nije imao svoj `BETTER_AUTH_URL` (Origin provjera je ispravno odbila); ispravljeno u `playwright.config.ts`.
- Vizuelno pregledani `raw/phase-4-screens/prijava-greska-390.png` i `-1440.png`. Ostale veličine (768/1024/1920) za stranicu prijave nisu snimane; 320 px: samo e2e provjera overflowa.
- Baze poslije testova: 0 test korisnika, 0 probnih oglasa i 0 `rate_limit` redova u test i dev bazi (prije zadnjeg Playwright pokretanja).

## Ograničenja i otvoreno
- **Next ne razlikuje proxy od klijenta**: `X-Forwarded-For` upisuje samo kad ga nema. Uz `TRUSTED_PROXIES` ko stigne do aplikacije mimo proxyja može sam odrediti svoju adresu. Aplikacija mora biti mrežno dostupna samo preko proxyja (dokumentovano u `.env.example`, ponašanje zabilježeno testom). Caddy upisuje samo adresu koju vidi, ne svoju, pa `TRUSTED_PROXIES` služi za dodatne hopove (npr. CDN).
- **Nema UI-ja** za promjenu/reset lozinke i pozivnice (faza 7): endpointi su testirani direktno kroz handler. Prijava i odjava imaju UI.
- Prijavljene su samo `auth.*` i `user.deactivated/activated` radnje; neuspjela prijava se bilježi bez emaila i aktera.
- Test ruta za owner-nivo Route Handler ne postoji u kodu (nema takve stvarne rute u fazi 4): omotač `ownerRoute/ownerAction` je testiran sa stvarnim sesijama, a owner-nivo stranica (`/admin/tim`) kroz HTTP.
- `Retry-After`: Better Auth šalje `X-Retry-After`; route handler dodaje standardni `Retry-After`.
- Vitest postavlja `TEST=true`, što Better Auth tretira kao test režim (IP fallback 127.0.0.1); test serveri se zato pokreću bez `TEST/VITEST*` varijabli.
- Dev baza: e2e „pogrešna prijava“ ostavlja po jedan red `auth.login.failed` u `audit_log` i brojač u `rate_limit` (obrisati nije moguće kao `ac_app`).
- Nije testirano: stvarni SMTP (samo mok funkcije za slanje; Mailpit nije korišten), dnevno čišćenje isteklih redova `rate_limit`/sesija.

## Stanje
Faza 4 je završena i STOP. Faza 5 nije započeta.
