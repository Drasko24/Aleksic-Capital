# Faza 5: Admin CRUD, izvještaj

Izvještaj je dopisan u nastavku sesije koja je pala na limitu. Provjere ispod su ponovo pokrenute u toj sesiji; pun izlaz je u `docs/plans/raw/phase-5-*.txt`.

## Isporučeno
- **Validacija i servis** (commit `0a9fcee`): zod `.strict()`, statusi, dostupnost, istaknuti (max 6), audit u istoj transakciji (`src/lib/admin/property-input.ts`, `src/lib/server/admin-properties.ts`).
- **Admin UI**: lista sa pretragom, filterima i paginacijom (`/admin`), nova forma, uređivanje, status panel, pregled prije objave (`/admin/nekretnine/[id]/pregled`), brisanje samo drafta uz dijalog potvrde.
- **Server Actions** (`src/app/admin/nekretnine/actions.ts`): create, update, publish, archive, setAvailability, setFeatured, delete. Svaka je u `ACTION_ACCESS` na nivou `admin`.
- **Objava je zaključana** dok nema validne fotografije (faza 6 otključava). Razlog je prikazan u status panelu.
- Matrica pristupa (`src/lib/access.ts`) proširena novim rutama i Actions.

## Dokazi po zahtjevima
| Zahtjev | Dokaz |
|---|---|
| Izmjena vidljiva bez builda; prvi javni zahtjev poslije mutacije vraća novo | `tests/admin/admin-http.test.ts`, blok „prvi javni zahtjev poslije svake mutacije“: stvarne Server Actions nad `next start`, provjera liste, detalja, početne, sitemapa i API-ja. |
| Matrica nivoa nad novim rutama i Actions | `tests/auth/access-matrix.test.ts`. Mutacioni dokaz: kad se zaštita ukloni iz `archivePropertyAction`, test pada (gost dobija `undefined` umjesto redirecta na `/prijava`); izlaz u `raw/phase-5-matrix-mutation.txt`. |
| **MAX_FEATURED = 6 sa advisory lock-om** | `pg_advisory_xact_lock(hashtext('ac:featured-limit'))` serijalizuje provjeru broja i upis (`admin-properties.ts`, oko reda 231). Testovi: 12 istovremenih zahtjeva na zasebnim konekcijama (tačno 6 uspije) i miješano isticanje/uklanjanje u više krugova. **Mutacioni dokaz:** bez lock-a oba testa padaju (12 umjesto 6 uspjeha; 7 > 6 u bazi); izlaz u `raw/phase-5-featured-lock-mutation.txt`. |
| Objava zaključana bez fotografije | Servisni testovi i HTTP test: status panel prikazuje razlog. |
| **Test-helper ruta uklonjena** | `src/app/api/test-helpers/invalidate` više ne postoji, `'/api/test-helpers/invalidate'` je izbačen iz `ROUTE_ACCESS`, a `public-http.test.ts` više ne testira helper. Invalidacija se u testovima provjerava stvarnim Server Actions. |
| Brisanje drafta uz potvrdu | E2E (`e2e/admin.spec.ts`) i screenshot `brisanje-dijalog-1440.png`. |

## Origin (Server Actions)
Next.js za Server Actions upoređuje samo **host** iz `Origin` zaglavlja s hostom zahtjeva, **ne i šemu**. Zahtjev sa `http://` na istom hostu stoga prolazi čak i kad se sajt služi preko `https://`. Zaštita je zato ograničena na host; šemu forsira tek TLS/proxy sloj (HSTS, redirect na https), a to je predmet infra faze.

Testirano (`admin-http.test.ts`, „Server Actions Origin“): tuđi host, `null`, sufiks-domen i drugi port su odbijeni bez upisa; ispravan Origin prolazi. **Nije testirano** da je razlika samo u šemi (http nasuprot https) prihvaćena; to proizlazi iz ponašanja Next-a i ovdje je navedeno kao poznato ograničenje, a ne kao dokazano testom.

## Provjere koje su stvarno izvršene
- `eslint .` i `tsc --noEmit`: exit 0 (`raw/phase-5-static.txt`).
- `vitest run`: 83/83 u 12 fajlova (`raw/phase-5-unit.txt`).
- `test:db`: 237 prošlo, **1 preskočen**, 21 fajl (`raw/phase-5-test-db.txt`). Preskočen je Caddy `tls internal` test (nema lokalne Docker slike); po planu je obavezan tek u fazi 8.
- `next build` uz zaustavljen db kontejner: exit 0; admin rute su dinamične, `/nekretnine/[slug]` SSG (`raw/phase-5-build-no-db.txt`). Kontejner je poslije ponovo pokrenut. Build je opet dopunio `tsconfig.json` (`.next-nodb` u `include`) i prepisao format, pa je to u diffu.
- Playwright jednom: 42 prošla, 6 preskočenih (admin spec se namjerno izvršava samo u `desktop` projektu), exit 0 (`raw/phase-5-playwright.txt`).

## Screenshotovi
U `docs/plans/raw/phase-5-screens/`: lista, pregled, nova forma, uređivanje nacrta i objavljenog na 390/768/1024/1440, plus `forma-greska-1440.png` i `brisanje-dijalog-1440.png`.
- Forma na 390: `docs/plans/raw/phase-5-screens/forma-nova-390.png`
- Forma na 1440: `docs/plans/raw/phase-5-screens/forma-nova-1440.png`

U ovoj sesiji pregledana su samo ta dva snimka (forma 390 i 1440). Raspored je čitljiv bez horizontalnog prelijevanja. Na 390 se smeđe dugme „Sačuvaj nacrt“ pojavljuje odmah ispod polja „Vrsta ponude“, a ne na kraju forme. Pretpostavljam da je to fiksna traka u snimku cijele stranice, ali nisam provjerio. Ostali snimci iz ranije sesije nisu ponovo pregledani. 1920 px nije snimljen za admin.

## Odstupanja i otvoreno
- Objava ostaje zaključana do faze 6 (po planu).
- Caddy test preskočen lokalno (vidi gore).
- Dev baza: e2e testovi ostavljaju audit redove koje `ac_app` ne može obrisati (kao u fazi 4).
- Nije verifikovano na 1920 px niti ručno na stvarnom uređaju.
