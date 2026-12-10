# Uvoz stanova u dev bazu: izvještaj

Izvršeno nad dev bazom `aleksic_capital` (localhost:5433), 2026-12-10. Prvo `archive:demo --apply`, zatim `import:stanovi --apply`. Detalji o poljima: `docs/plans/stanovi-inventar.md`.

## Sažetak
- Demo oglasi arhivirani: **14** (`is_demo = true`; seed-demo i fixture-i nisu dirani).
- Uvezeno i **objavljeno**: **24** od 25 stanova, ukupno **200** fotografija (WebP varijante, EXIF/GPS uklonjen).
- Nacrti: **0**. Odbijeno: **1** (STAN10, vidi dolje).
- Istaknuto: **6** (maksimum 6).
- Audit: 1 zapis `property.imported` (samo brojači) + uobičajeni zapisi po oglasu/fotografiji (akter: sistem, bez lica).
- **Keš javnog sajta NIJE istaknut** iz skripte: `revalidateTag` radi samo unutar Next procesa (`Invariant: static generation store missing`). Neuspjeh je zabilježen (audit `property.cache_invalidation_failed`). Posljedica: dev server koji je radio tokom uvoza i dalje prikazuje stari katalog dok se ne **restartuje** (ili dok se u adminu ne uradi bilo koja izmjena oglasa, što po kodu ističe `catalog` tag; nije provjereno na pokrenutom serveru). Novi server (provjereno na zasebnom buildu, port 3190) odmah prikazuje 24 stanova, nijedan demo.

## Objavljeni oglasi (24)
- `namjesten-jednosoban-stan-pobrezje-stan1` (STAN1, 8 foto)
- `jednosoban-stan-sa-garaznim-mjestom-vezirov-most-stan2` (STAN2, 8 foto)
- `dvosoban-stan-sa-dvije-terase-blok-9-stan3` (STAN3, 6 foto, istaknut)
- `jednosoban-stan-sa-terasom-zabjelo-stan4` (STAN4, 9 foto)
- `namjesten-jednosoban-stan-pobrezje-stan5` (STAN5, 9 foto)
- `jednosoban-stan-city-kvart-stan6` (STAN6, 8 foto, istaknut)
- `dvosoban-stan-gintas-stan7` (STAN7, 9 foto)
- `lux-jednosoban-stan-central-point-stan8` (STAN8, 10 foto, istaknut)
- `jednosoban-stan-sa-garaznim-mjestom-new-city-stan9` (STAN9, 8 foto)
- `lux-jednosoban-stan-tolosi-stan11` (STAN11, 6 foto, istaknut)
- `jednosoban-stan-sa-terasom-centar-podgorice-stan12` (STAN12, 8 foto)
- `jednosoban-stan-sa-terasom-stari-aerodrom-stan13` (STAN13, 7 foto)
- `lux-jednosoban-stan-sa-garazom-city-kej-stan14` (STAN14, 7 foto, istaknut)
- `dvosoban-stan-sa-dva-kupatila-kod-krivog-mosta-stan15` (STAN15, 9 foto)
- `jednosoban-stan-sa-terasom-pobrezje-stan16` (STAN16, 9 foto)
- `jednosoban-stan-sa-terasom-kod-krivog-mosta-stan17` (STAN17, 7 foto)
- `jednosoban-stan-pobrezje-stan18` (STAN18, 9 foto)
- `jednosoban-stan-pobrezje-stan19` (STAN19, 8 foto)
- `dvosoban-stan-blok-9-stan20` (STAN20, 8 foto)
- `jednosoban-stan-sa-terasom-city-kvart-stan21` (STAN21, 10 foto)
- `dvosoban-stan-iza-delte-stan22` (STAN22, 9 foto)
- `luksuzan-dvosoban-stan-sa-garaznim-mjestom-city-kvart-stan23` (STAN23, 9 foto, istaknut)
- `dvosoban-dupleks-stan-blok-9-stan24` (STAN24, 10 foto)
- `dvosoban-stan-sa-terasom-centar-podgorice-stan25` (STAN25, 9 foto)

## Nacrti i odbijeni
- **Nacrta nema.**
- **STAN10** (nije uvezen): struktura (broj soba): Izaberite strukturu. Opis kaže samo „stan“ bez broja soba; `structure` je obavezno polje i u bazi i u zod šemi, pa ni nacrt ne može nastati bez izmišljanja podatka. Dodaje se ručno kroz admin (novi oglas) uz dopunu strukture; tekst i fotografije su u `docs/assets/raw/STANOVI/STAN10`, a pripremljena polja u `scripts/data/stanovi.ts`.

## Istaknuti oglasi (6)
- `dvosoban-stan-sa-dvije-terase-blok-9-stan3`
- `jednosoban-stan-city-kvart-stan6`
- `lux-jednosoban-stan-central-point-stan8`
- `lux-jednosoban-stan-tolosi-stan11`
- `lux-jednosoban-stan-sa-garazom-city-kej-stan14`
- `luksuzan-dvosoban-stan-sa-garaznim-mjestom-city-kvart-stan23`

## Izostavljeni lični podaci po stanu
U javna polja oglasa nisu upisani: tačna adresa (ulica, kućni broj), ime zgrade, orijentiri po imenu, broj stana i ime vlasnika. **Nijedan opis ne sadrži broj stana ni ime vlasnika.** Telefoni 068 881 885 / 068 881 886 su isti u svim opisima (kontakt agencije, ne dio oglasa) i nisu upisani. Dodavanje adrese kasnije je odluka vlasnika sajta kroz admin.

| Folder | Izostavljeno |
|---|---|
| STAN1 | Ulica 4. jula (Pobrežje); zgrada Zetagradnje. |
| STAN2 | Nema ulice ni broja; „Vezirov most“ ostaje kao kvart. |
| STAN3 | Nema ulice ni broja; „Blok 9“ ostaje kao kvart. |
| STAN4 | Ulica Iva Vizina; orijentir „iza Multikoma“. |
| STAN5 | Ulica 4. jula (Pobrežje). |
| STAN6 | Nema ulice ni broja; „City kvart“ ostaje kao kvart. |
| STAN7 | Zgrada „Lepa Kata“ (kod Gintaša). |
| STAN8 | Nema ulice; zgrada se zove isto kao kvart („Central Point“), pa je ostalo kao kvart. |
| STAN9 | Nema ulice ni broja; „New City“ ostaje kao kvart. |
| STAN10 | Orijentir „preko puta Super Volija (zgrada u kojoj se nekada nalazio Beko)“. Stan nije uvezen. |
| STAN11 | Zgrada „Family Residence Kips“ (Tološi). |
| STAN12 | Ulica Miljana Vukova. |
| STAN13 | Bulevar Pera Ćetkovića. |
| STAN14 | Nema ulice; „City Kej“ ostaje kao kvart. |
| STAN15 | Nema ulice; „Kod Krivog mosta“ ostaje kao kvart. |
| STAN16 | Ulica 4. jul (Pobrežje). |
| STAN17 | Ulica Vukašina Markovića (kod Krivog mosta). |
| STAN18 | Ulica 4. jula (Pobrežje); zgrada Zetagradnje. |
| STAN19 | Ulica 4. jula; zgrada Zetagradnje. |
| STAN20 | Ulica Sima Barovića (Blok 9). |
| STAN21 | Zgrada Milmedika (City kvart). |
| STAN22 | Zgrada „Abex“ (iza Delte). |
| STAN23 | Nema ulice ni broja; „City kvart“ ostaje kao kvart. |
| STAN24 | Nema ulice ni broja; „Blok 9“ ostaje kao kvart. |
| STAN25 | Ulica Miljana Vukova, kućni broj 23. |

## Stanovi kojima je grad pretpostavljen iz kvarta (16)
Opis ovih stanova ne navodi grad. Upisan je `podgorica` jer su kvartovi (Zabjelo, Gintaš, New City, Tološi, Stari Aerodrom, City Kej, Krivi most, Pobrežje, Blok 9, City kvart, iza Delte) u Podgorici. Treba potvrditi sa agencijom; ispravka je izmjena polja "Grad" u adminu.
- `jednosoban-stan-sa-terasom-zabjelo-stan4` (STAN4)
- `dvosoban-stan-gintas-stan7` (STAN7)
- `jednosoban-stan-sa-garaznim-mjestom-new-city-stan9` (STAN9)
- `lux-jednosoban-stan-tolosi-stan11` (STAN11)
- `jednosoban-stan-sa-terasom-stari-aerodrom-stan13` (STAN13)
- `lux-jednosoban-stan-sa-garazom-city-kej-stan14` (STAN14)
- `dvosoban-stan-sa-dva-kupatila-kod-krivog-mosta-stan15` (STAN15)
- `jednosoban-stan-sa-terasom-pobrezje-stan16` (STAN16)
- `jednosoban-stan-sa-terasom-kod-krivog-mosta-stan17` (STAN17)
- `jednosoban-stan-pobrezje-stan18` (STAN18)
- `jednosoban-stan-pobrezje-stan19` (STAN19)
- `dvosoban-stan-blok-9-stan20` (STAN20)
- `jednosoban-stan-sa-terasom-city-kvart-stan21` (STAN21)
- `dvosoban-stan-iza-delte-stan22` (STAN22)
- `luksuzan-dvosoban-stan-sa-garaznim-mjestom-city-kvart-stan23` (STAN23)
- `dvosoban-dupleks-stan-blok-9-stan24` (STAN24)

Ostalih 8 stanova (STAN1, 2, 3, 5, 6, 8, 12, 25) navode Podgoricu u opisu; STAN10 nije uvezen.

## Upozorenja o fotografijama
- HEIC: **0**. Preko 50 MP: **0**. Ispod 480 px: **0**. Odbijene pri uvozu: **0**.
- Sve su JPEG snimci iz WhatsApp-a, širine 720 do 1600 px (nijedna ne dostiže 1920 px): na velikim ekranima hero/galerija će biti mekša; za bolji izgled trebaju originalne fotografije.
- Veliki broj fotografija je uspravan (portret); u kartici i heroju se kadriraju, pa je naslovna birana tako da se kadrira dobro. Ako neki kadar ne valja, naslovna se mijenja u adminu.
- Pojedine fotografije prikazuju lične predmete (magneti na frižideru, odjeća); nije mijenjano, ali vrijedi pregledati galeriju prije javne objave.

## Napomene
- **Baner „demonstracijski primjeri“** se više ne prikazuje kad nema objavljenih demo oglasa (dopuna poslije uvoza). Indeksiranje je odvojeno: sajt je `noindex` dok `SITE_INDEXABLE` nije `true`.
- Cijene su mjesečne (sve je izdavanje). Gdje opis ne kaže period (npr. STAN2, STAN25), podrazumijeva se mjesečno kao kod ostalih.
- Grad je `podgorica` za sve; za stanove čiji opis ne navodi grad izveden je iz kvarta (Zabjelo, Blok 9, Tološi...). Pogledati inventar.
- U dev bazi postoji i vaš nacrt `hshshshs` (nije iz uvoza, nije dirano).
- Ponovno pokretanje `npm run import:stanovi -- --apply` je bezbjedno: postojeći oglasi i fotografije se ne dupliraju i ne prepisuju.
- Zamjena fotografija jednog stana: `npm run import:stanovi -- --replace-photos <slug|folder> [--apply]` (dry-run je podrazumijevan). Nove se obrade i dodaju prije brisanja starih; stari fajlovi se brišu tek poslije commita. Poslije: `npm run cache:clear` + restart (lokalno), restart app kontejnera (produkcija).
