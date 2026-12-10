# Plan ručnog testiranja (DEV, grana `backend`)

Za osobu koja testira sajt i admin panel. Automatski testovi (vitest, Playwright) pokrivaju veliki dio logike, ali ovo su provjere koje radi čovjek u pravom browseru. Sve ide **samo na lokalnom DEV okruženju**. Ne koristiti produkcioni server ni stvarne podatke.

Oznake: `[ ]` provjeriti, **Očekivano** je kriterijum prolaza. Greške bilježiti na kraju (tabela „Nalazi").

## 0. Priprema

1. Docker mora raditi. U korijenu projekta:
   ```
   npm run db:up        # Postgres 5433 + Mailpit (SMTP 1026, web 8026)
   npm run db:migrate   # migracije
   npm run db:seed      # demo oglasi (po potrebi)
   ```
2. `.env` mora postojati (kopija `.env.example`; prave vrijednosti ne dijeliti niti lijepiti u chat). Za lokalni rad: `BETTER_AUTH_URL=http://localhost:3000`, `SMTP_HOST=localhost`, `SMTP_PORT=1026`.
3. Pokrenuti: `npm run dev`, pa otvarati **`http://localhost:3000`** (ne `127.0.0.1`, ne LAN adresu, osim ako se koristi `npm run dev:lan` za telefon). Mejlovi iz aplikacije stižu u **Mailpit: http://localhost:8026**.
4. Preporuka: isprobati u običnom prozoru i u privatnom (drugi korisnik/sesija), Chrome i Safari, desktop (1440) i telefon (390).

## 1. Kreiranje prvog vlasnika (owner)

Samo iz pravog terminala (TTY). Lozinka se unosi bez ehoa i nikad kroz argumente.
```
npm run auth:create-owner
```
Unijeti email, ime i prezime, lozinku (dvaput). Lozinka: najmanje 10 znakova, ne smije biti uobičajena, sadržati email ni biti u poznatim curenjima (HIBP provjera, traži internet; za offline test `HIBP_ENABLED=false`).

**Očekivano:** `Owner kreiran (id …).` Isti email drugi put: odbijeno („nalog već postoji“). Slaba lozinka: poruka o politici, ništa se ne kreira.

Izlaz u nuždi (zaboravljena lozinka, a reset mejl ne stiže): `npm run auth:create-owner -- --reset-password` (briše sve sesije naloga). Detalji u `docs/handoff.md`.

## 2. Prijava, odjava, sesija

- [ ] `/prijava`: ispravan email i lozinka vode u `/admin`.
- [ ] Pogrešna lozinka: opšta poruka (ne otkriva da li nalog postoji). Poslije više neuspjeha (10 za isti email+IP u 15 min) dolazi poruka o ograničenju; poslije čekanja prijava opet radi.
- [ ] `/admin` bez prijave: preusmjerenje na `/prijava`.
- [ ] „Odjavi se“: povratak na prijavu. Dugme „Nazad“ u browseru ne otvara admin sadržaj. Ponovno otvaranje `/admin` traži prijavu.
- [ ] Odjava u jednom prozoru ne dira drugu sesiju istog naloga (drugi browser ostaje prijavljen).
- [ ] Sesija traje 24 h (apsolutno); ručno se ne testira, pokriveno automatskim testom.

## 3. Kreiranje korisnika (admin) kroz pozivnicu

Samo vlasnik. Prijavljen kao owner:
1. `/admin/tim` → unijeti email nove osobe i ulogu **Administrator** → pošalji pozivnicu.
2. Otvoriti **Mailpit (http://localhost:8026)**, otvoriti poruku, kliknuti link ka `/pozivnica`.
3. U **privatnom prozoru** unijeti ime i lozinku → potvrditi → prijaviti se tim nalogom.

**Očekivano:**
- [ ] Pozivnica se pojavljuje u listi sa rokom (važi 48 h, jednokratna).
- [ ] Link iskorišten drugi put: neispravna/istekla pozivnica.
- [ ] „Pošalji ponovo“ šalje novu poruku (stari link prestaje da važi); „Povuci“ poništava pozivnicu (link više ne radi).
- [ ] Nova osoba se prijavljuje i vidi admin, ali **ne vidi** `/admin/tim` ni `/admin/audit` (rezervisano za vlasnika; adresa direktno u browseru daje 404 ili preusmjerenje).
- [ ] Pozivnica sa ulogom **Vlasnik** daje drugog vlasnika.
- [ ] Slaba lozinka na formi pozivnice: poruka, nalog se ne kreira.

## 4. Upravljanje timom (vlasnik)

- [ ] Promjena uloge u istom redu liste.
- [ ] Deaktivacija naloga: ta osoba je **odmah** odjavljena (osvježiti njen prozor) i ne može se prijaviti. Ponovna aktivacija vraća prijavu.
- [ ] Vlastiti nalog se ne može deaktivirati; ne može se ukloniti/degradirati zadnji aktivni vlasnik.
- [ ] `/admin/audit`: bilježi prijave, neuspjele prijave, odjave, pozivnice, promjene lozinke, deaktivacije. **Ne smije** prikazivati lozinke, tokene ni emailove.

## 5. Lozinke

- [ ] `/zaboravljena-lozinka`: unijeti postojeći email → u Mailpitu stiže link (važi 30 min, jednokratan). Nepostojeći email daje **isti** odgovor, bez mejla.
- [ ] `/reset-lozinke` preko linka: nova lozinka važi, stara ne, **sve sesije su odjavljene** (provjeriti u drugom prozoru).
- [ ] Više od 3 zahtjeva za reset istog emaila u 15 min: odgovor ostaje isti, ali mejl ne stiže (zaštita od zatrpavanja). Izlaz u nuždi: sekcija 1.
- [ ] `/admin/nalog`: promjena lozinke (traži staru). Sve **druge** sesije se odjavljuju, trenutna ostaje.

## 6. Oglasi (nekretnine)

Admin → `/admin` (lista) → „Novi oglas“.
- [ ] Obavezna polja (naslov, vrsta ponude prodaja/izdavanje, grad, površina, cijena) se validiraju; poruke na ijekavici.
- [ ] Novi oglas je **nacrt** i **nije** vidljiv na javnom sajtu.
- [ ] Uređivanje i čuvanje mijenja podatke; osvježavanje potvrđuje.
- [ ] Statusi: nacrt → objavljen → arhiviran. Dostupnost: dostupno / rezervisano / prodato / izdato.
- [ ] „Istaknuti“ oglas se pojavljuje na početnoj.
- [ ] „Pregled“ (`/admin/nekretnine/<id>/pregled`) prikazuje nacrt onako kako će izgledati.
- [ ] Objava: oglas se pojavljuje u `/prodaja` ili `/izdavanje`, na `/nekretnine/<slug>`, u pretrazi, filterima i sortiranju. Arhiviranje ga uklanja sa javnog sajta (detalj daje 404). Promjena je vidljiva javno bez dugog čekanja (keš se invalidira).
- [ ] Dva oglasa sa istim slug-om ili referentnim brojem: forma javlja da je vrijednost zauzeta (ne pada). Istovremeno uređivanje istog oglasa od dvije osobe nije posebno zaštićeno u kodu (važi zadnje čuvanje), pa to samo zabilježiti kao zapažanje.

## 7. Fotografije

- [ ] Upload JPEG, PNG i WebP do 15 MB; veći fajl se odbija sa jasnom porukom. Do 40 fotografija po oglasu.
- [ ] Više fotografija odjednom: svaka ima status; pad jedne ne ruši ostale.
- [ ] Promjena redosljeda, naslovna fotografija, brisanje (nestaje i na javnom sajtu).
- [ ] Neispravan fajl (npr. preimenovan `.txt` u `.jpg`) se odbija.
- [ ] Pregled na javnom sajtu: galerija radi, slike se učitavaju u razumnom vremenu.
- [ ] **Ručno, na pravom telefonu:** upload iz Photos i iz Files na iPhone-u (HEIC → JPEG). Ovo automatski nije pokriveno.

## 8. Javni sajt (provjera da backend ništa nije pokvario)

Na 390, 768, 1024, 1440 px:
- [ ] Početna: header je **providan na vrhu hero slike i postaje bijel/kompaktan čim se skroluje**; hero slika i sve fotografije se učitavaju (otvoriti konzolu: bez 404 i crvenih grešaka).
- [ ] Tema dan/noć radi i pamti se.
- [ ] `/prodaja`, `/izdavanje`, `/nekretnine`: filteri i sortiranje, parametri u URL-u (kopirani link daje isti prikaz), prazno stanje.
- [ ] Detalj oglasa: galerija, mapa, kontakt forma; naslov sa posebnim znacima (`<`, `&`) se prikazuje kao tekst, ne kao kod.
- [ ] `/sacuvano`: dodavanje/uklanjanje srca, ostaje poslije osvježavanja.
- [ ] `/o-nama`, `/tim/<slug>`, `/kontakt`: sadržaj, linkovi, forma za kontakt. Forma ne smije lažno javiti uspjeh ako slanje nije stvarno uspjelo.
- [ ] Tastatura (Tab, vidljiv fokus), `prefers-reduced-motion`, bez horizontalnog skrola na 320 px.

## 9. Pristup i bezbjednost (brza ručna provjera)

- [ ] Odjavljen: `/admin`, `/admin/tim`, `/admin/audit`, `/admin/nekretnine/nova` preusmjeravaju na `/prijava`.
- [ ] Prijavljen kao admin: `/admin/tim` i `/admin/audit` nisu dostupni.
- [ ] Neprijavljen poziv `/api/admin/photos` (npr. iz konzole `fetch('/api/admin/photos',{method:'POST'})`): 401.
- [ ] `/api/auth/get-session` i `/api/auth/update-user` daju 404 (namjerno su isključeni; radi samo prijava i promjena lozinke).
- [ ] Veliko tijelo zahtjeva na javnu formu (preko 32 KB) vraća grešku, ne pada server.

## 10. Što se NE testira ovdje (odloženo za infra fazu)

Produkcioni SMTP (SPF/DKIM), HTTPS/HSTS na Caddy-ju, mrežna izolacija aplikacije, backup, produkcioni `TRUSTED_PROXIES`. Vidi `docs/handoff.md`.

## Nalazi

| # | Gdje (URL / korak) | Šta se desilo | Očekivano | Browser/uređaj | Ozbiljnost |
|---|---|---|---|---|---|
| 1 | | | | | |

## Čišćenje poslije testiranja

Testni nalozi i oglasi se brišu kroz admin (deaktivacija naloga, arhiviranje oglasa). Potpuni reset lokalne baze: `docker compose down -v` (briše volumen `acpgdata` sa SVIM lokalnim podacima), pa ponovo `npm run db:up`, `db:migrate`, `db:seed` i `auth:create-owner`. Samo DEV; ništa od ovoga ne ide na produkciju.
