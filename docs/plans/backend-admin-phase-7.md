# Faza 7: tim, pozivnice, mejl, reset i promjena lozinke, audit (izvještaj)

Grana `backend`, samo DEV. Bez pusha, mergea, deploymenta i OVH pristupa.

## Stavke prije faze 7
1. **RSS** (`tests/admin/photos-rss.test.ts`, `raw/phase-7-memory.txt`): svjež `next start`, zagrijavanje (5 javnih stranica + 1 upload 12 MP), pa 5 paralelnih pravih 12 MP JPEG-ova: **bazna linija 283 MB, vrh 395 MB, priraštaj 113 MB**, svi 201. Raniji „545 MB bazna linija" bio je izmjeren na serveru već opterećenom prethodnim testovima. Nije mjereno blizu 50 MP (ostaje otvoreno).
2. **Pun red u browseru** (`e2e/upload-queue.spec.ts`, Chromium i WebKit 27.2, `raw/phase-7-upload-queue.txt`): 10 fotografija odjednom kroz UI. (a) Pozadinski 12 MP uploadi pune red: UI je dobio stvarne 503 (Chromium 1, WebKit 2) i ponovio sa istim uploadId; (b) prvi pokušaj svakog fajla prekinut (`connectionreset`, ponašanje kad preglednik 503 vidi kao mrežnu grešku): svi imaju 2 pokušaja sa istim uploadId. Ishod svuda: 10 kartica i poslije reload-a, 10 jedinstvenih uploadId, bez duplikata. Klijent: mrežna greška se ponavlja do 4 puta, backoff 1/2/4/8 s; 503 poštuje Retry-After (1–10 s, do 4 puta); 4xx validacione greške se ne ponavljaju. Napomena: UI šalje fajlove jedan po jedan, pa 503 nastaje samo kad server opterećuju drugi klijenti.
3. **Alt tekst**: već je bio automatski `<naslov>, fotografija N` (`admin-photos.ts`); bez izmjene.
4. **Plan**: §15.E (BETTER_AUTH_URL = tačan javni origin; www↔apex redirect na edge-u).

## Faza 7: šta je napravljeno
- **Šema**: `admin_invitation` (postojala iz faze 1) proširena migracijom 0003 (`sent_at`, `revoked_at`, uloga owner/admin, uniq. aktivna pozivnica po emailu); nova `password_reset` (0002). Moja prva verzija je pogrešno napravila duplikat tabele `invitation`; ispravljeno novom migracijom 0003, 0002 nije mijenjana.
- **Tokeni**: `randomBytes(32)` (256 bita, base64url 43 znaka), u bazi samo SHA-256, u fragmentu linka (`#t=`), uklanja se iz adresne trake. Pozivnica 48 h, reset 30 min. Jednokratnost: atomičan `UPDATE … WHERE nije iskorišćen AND nije istekao RETURNING`.
- **Reset je vlastiti tok, ne Better Auth-ov**: njegov token (`generateId(24)`) ima ~143 bita, a traženo je ≥256. `sendResetPassword` je uklonjen iz konfiguracije (njegovi reset endpointi su neupotrebljivi); testovi faze 4 koji su ga koristili prebačeni.
- **Atomičnost**: prihvatanje pozivnice i reset rade u jednoj transakciji; `internalAdapter` je vezan za transakcioni klijent (`createAuthForDb(tx)`), pa kreiranje korisnika + credential naloga + iskorišćavanje pozivnice + audit ili sve ili ništa (test prekida drugi korak). Deaktivacija/aktivacija/uloga su direktni SQL u transakciji sa auditom (test sa DB trigerom koji obara audit).
- **Zadnji owner**: svi aktivni owner-i se zaključaju `FOR UPDATE` (redom po id-u), pa se konkurentne deaktivacije/degradacije serijalizuju (6 rundi, uvijek ostaje jedan). Samoizmjena (deaktivacija/uloga) zabranjena.
- **Deaktivacija** briše sesije; promjena i reset lozinke brišu SVE sesije (kod promjene izdaje se jedna nova u odgovoru).
- **Javni endpointi** (`/api/invitations/accept`, `/api/password/request`, `/api/password/reset`): tačan Origin, limit po IP-u i emailu, tijelo ≤ 8 KB. Reset zahtjev vraća isti odgovor za nepostojeći nalog, mejl ide poslije odgovora (`after`). Pogrešan email/istek/ponovna upotreba pozivnice daju isti ishod. Uloga dolazi samo iz reda pozivnice.
- **Mejl**: linkovi iz `BETTER_AUTH_URL`, nikad iz Host-a. Pad slanja: pozivnica ostaje (`sent_at` null), vlasnik dobija poruku i „Pošalji ponovo“ (rotira token, bez duplikata); log samo `ime greške + kod`, bez adrese i tokena. Reset: SMTP provjera → 503 sa jasnom porukom.
- **Start-guard**: `instrumentation.ts` → `runStartGuard()`; u `NODE_ENV=production` prazan/mailpit/localhost/127.0.0.1 SMTP host zaustavlja proces (prvo je Next ostajao živ i vraćao 500, pa je dodat `process.exit(1)`). Test servere i e2e omogućava `AC_ALLOW_LOCAL_SMTP=1` (dokumentovati; nikad u pravom okruženju).
- **UI**: `/admin/tim` (owner), `/admin/audit` (owner, zadnjih 50/100/200, bez emailova i tokena), `/admin/nalog` (promjena lozinke), `/pozivnica`, `/zaboravljena-lozinka`, `/reset-lozinke`, link na prijavi. Postojeća paleta, latinica, ijekavica. Sve u `ROUTE_ACCESS`/`ACTION_ACCESS` (owner-only za tim); matrica ih pokriva bez ručne registracije.

## Provjere stvarno izvršene
- `eslint .` i `tsc --noEmit`: exit 0 (`raw/phase-7-static.txt`).
- `vitest run`: 90/90 (`raw/phase-7-unit.txt`).
- `test:db` (vitest.db): **339 prošlo, 1 preskočen** (CI preduslov Caddy testa kao i ranije), 29 fajlova (`raw/phase-7-test-db.txt`). Novo: `team.test.ts`, `team-reset.test.ts`, `mail.test.ts` (stvarna isporuka kroz Mailpit, pad SMTP-a, start-guard na pravom `next start`), `team-http.test.ts`.
- Playwright `--reporter=line`: **71 prošlo, 6 preskočeno** (`raw/phase-7-playwright.txt`); novo: `team-flow` (desktop i mobile), `upload-queue` (Chromium, WebKit). Snimci u `raw/phase-7-screens/` (390 i 1440 za nove stranice).
- Nisam ponavljao `next build` bez baze nakon faze 7 posebno (build u testovima ide sa praznim DATABASE_URL i prolazi), niti matrix mutacioni test.

## Ograničenja i otvoreno
- **iPhone Photos/Files, RSS blizu 50 MP, konkurentni orphan cleanup**: i dalje otvoreno.
- Snimci samo 390/1440 za nove stranice (768/1024/1920 i 320 nisu rađeni).
- Audit prikazuje sirove ključeve za `property.*` događaje (samo `auth/user/invitation` imaju prevode).
- Na desktopu se „Deaktiviraj“ prelama ispod selekta uloge (čitljivo, ali nije jedna linija).
- `deactivateUser/activateUser` u `auth-internal.ts` ostali su (koriste ih stari testovi); tim koristi transakcione verzije iz `team.ts`.
- Zaboravljeno-lozinka i reset nemaju per-token limit, samo IP i email; bez TRUSTED_PROXIES IP bucket je zajednički.
- Pad slanja reset mejla poslije odgovora samo se loguje (korisnik ne smije saznati postojanje naloga).
- E2E i testovi ostavljaju audit redove (ac_app ih ne može brisati).
- Dodato `AC_ALLOW_LOCAL_SMTP` i `MAILPIT_API_URL` (test): treba ih navesti u `.env.example`.
