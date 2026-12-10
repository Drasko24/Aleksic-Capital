# Inventar stanova za uvoz (docs/assets/raw/STANOVI)

Izvor: 25 foldera, jedan stan po folderu (fotografije + `stanN-opis.txt`). Sirovi materijal je u `.gitignore` (privatno). Ovaj dokument **ne sadrži** tačne adrese, brojeve stanova, imena vlasnika ni telefone; oni idu samo u izvještaj (`docs/plans/stanovi-uvoz.md`).

Sva izdavanja (`transaction` = rent), tip `apartment` (osim STAN24 `duplex`), grad **podgorica** (postoji u `data/locations.ts`; nijedan stan ne traži novi grad). Telefoni u opisima (agencijski brojevi) ne ulaze u opis oglasa.

## Polja koja nijedan opis ne sadrži (PRAZNO za svih 25)
Godina gradnje, stolarija, energetski razred, ukupno spratova (osim STAN24), depozit, minimalni zakup, tačna adresa.

## Fotografije (tehnički pregled)
| Folder | Foto | Format | Širine (px) | MP | HEIC | >50 MP | <480 px |
|---|---|---|---|---|---|---|---|
| STAN1 | 8 | jpeg | 1200–1600 | 1.92–1.92 | 0 | 0 | 0 |
| STAN2 | 8 | jpeg | 810–810 | 0.87–0.87 | 0 | 0 | 0 |
| STAN3 | 6 | jpeg | 1024–1024 | 0.59–0.79 | 0 | 0 | 0 |
| STAN4 | 9 | jpeg | 1200–1200 | 1.92–1.92 | 0 | 0 | 0 |
| STAN5 | 9 | jpeg | 1200–1600 | 1.92–1.92 | 0 | 0 | 0 |
| STAN6 | 8 | jpeg | 1024–1024 | 0.79–0.79 | 0 | 0 | 0 |
| STAN7 | 9 | jpeg | 1600–1600 | 1.71–1.72 | 0 | 0 | 0 |
| STAN8 | 10 | jpeg | 1200–1600 | 1.92–1.92 | 0 | 0 | 0 |
| STAN9 | 8 | jpeg | 1200–1600 | 1.92–1.92 | 0 | 0 | 0 |
| STAN10 | 5 | jpeg | 738–1200 | 1.18–1.92 | 0 | 0 | 0 |
| STAN11 | 6 | jpeg | 1195–1195 | 1.07–1.07 | 0 | 0 | 0 |
| STAN12 | 8 | jpeg | 1200–1600 | 1.92–1.92 | 0 | 0 | 0 |
| STAN13 | 7 | jpeg | 1200–1200 | 1.92–1.92 | 0 | 0 | 0 |
| STAN14 | 7 | jpeg | 900–900 | 1.44–1.44 | 0 | 0 | 0 |
| STAN15 | 9 | jpeg | 739–1200 | 0.71–1.92 | 0 | 0 | 0 |
| STAN16 | 9 | jpeg | 720–970 | 0.92–1.24 | 0 | 0 | 0 |
| STAN17 | 7 | jpeg | 1200–1600 | 1.92–1.92 | 0 | 0 | 0 |
| STAN18 | 9 | jpeg | 810–1440 | 0.87–1.56 | 0 | 0 | 0 |
| STAN19 | 8 | jpeg | 1600–1600 | 1.92–1.92 | 0 | 0 | 0 |
| STAN20 | 8 | jpeg | 1600–1600 | 1.92–1.92 | 0 | 0 | 0 |
| STAN21 | 10 | jpeg | 1200–1200 | 1.92–1.92 | 0 | 0 | 0 |
| STAN22 | 9 | jpeg | 840–840 | 0.53–0.94 | 0 | 0 | 0 |
| STAN23 | 9 | jpeg | 1600–1600 | 1.71–1.71 | 0 | 0 | 0 |
| STAN24 | 10 | jpeg | 1280–1280 | 1.23–1.23 | 0 | 0 | 0 |
| STAN25 | 9 | jpeg | 1070–1170 | 0.88–1.82 | 0 | 0 | 0 |

Ukupno 205 fotografija, sve JPEG (WhatsApp izvezene), najveća 332 KB; nema HEIC-a, nema fajlova iznad 50 MP ni užih od 480 px. Većina je mala (najšira 1600 px), pa su veće varijante (1920 px) neoštre; to je ograničenje izvora, ne uvoza. EXIF/GPS se uklanja obradom pri uvozu.

## Polja po stanu
Skraćenice: struktura 1=one-bedroom, 2=two-bedroom; spr. = sprat; ter. = terasa m².

| Folder | Naslov | Struktura | Kvart | m² | € / mj. | Sobe | Kup. | Spr. | Namještenost | Sadržaji |
|---|---|---|---|---|---|---|---|---|---|---|
| STAN1 | Namješten jednosoban stan, Pobrežje | one-bedroom | Pobrežje | 45 | 400 | 1 | PRAZNO | 3 | furnished | elevator, parking |
| STAN2 | Jednosoban stan sa garažnim mjestom, Vezirov most | one-bedroom | Vezirov most | 48 | 500 | 1 | PRAZNO | PRAZNO | furnished | garage, parking |
| STAN3 | Dvosoban stan sa dvije terase, Blok 9 | two-bedroom | Blok 9 | 66 | 550 | 2 | PRAZNO | 6 | PRAZNO | elevator, terrace, parking |
| STAN4 | Jednosoban stan sa terasom, Zabjelo | one-bedroom | Zabjelo | 40 (+20 ter.) | 400 | 1 | PRAZNO | PRAZNO | furnished | terrace, parking |
| STAN5 | Namješten jednosoban stan, Pobrežje | one-bedroom | Pobrežje | 55 | 450 | 1 | PRAZNO | 2 | furnished | elevator |
| STAN6 | Jednosoban stan, City kvart | one-bedroom | City kvart | 55 | 500 | 1 | PRAZNO | 3 | furnished | elevator |
| STAN7 | Dvosoban stan, Gintaš | two-bedroom | Gintaš | 70 | 500 | 2 | 1 | PRAZNO | PRAZNO | elevator, balcony |
| STAN8 | Lux jednosoban stan, Central Point | one-bedroom | Central Point | 50 | 650 | 1 | PRAZNO | 9 | furnished | elevator |
| STAN9 | Jednosoban stan sa garažnim mjestom, New City | one-bedroom | New City | 45 | 600 | 1 | PRAZNO | 5 | furnished | elevator, garage, new-build |
| STAN10 | Namješten stan, City kvart | PRAZNO | City kvart | 47 | 500 | PRAZNO | PRAZNO | 4 | furnished | PRAZNO |
| STAN11 | Lux jednosoban stan, Tološi | one-bedroom | Tološi | 41 | 550 | 1 | PRAZNO | 4 | furnished | parking, new-build |
| STAN12 | Jednosoban stan sa terasom, centar Podgorice | one-bedroom | Centar | 58 | 430 | 1 | PRAZNO | 9 | PRAZNO | elevator, terrace |
| STAN13 | Jednosoban stan sa terasom, Stari Aerodrom | one-bedroom | Stari Aerodrom | 40 | 400 | 1 | PRAZNO | 4 | furnished | elevator, terrace, parking |
| STAN14 | Lux jednosoban stan sa garažom, City Kej | one-bedroom | City Kej | 45 | 600 | 1 | PRAZNO | 5 | furnished | elevator, garage |
| STAN15 | Dvosoban stan sa dva kupatila, kod Krivog mosta | two-bedroom | Kod Krivog mosta | 71 | 600 | 2 | 2 | 2 | furnished | elevator, air-conditioning, parking |
| STAN16 | Jednosoban stan sa terasom, Pobrežje | one-bedroom | Pobrežje | 35 | 470 | 1 | PRAZNO | 2 | furnished | elevator, terrace, parking |
| STAN17 | Jednosoban stan sa terasom, kod Krivog mosta | one-bedroom | Kod Krivog mosta | 50 | 450 | 1 | PRAZNO | 2 | furnished | elevator, terrace, parking |
| STAN18 | Jednosoban stan, Pobrežje | one-bedroom | Pobrežje | 55 | 500 | 1 | PRAZNO | 3 | furnished | elevator, parking |
| STAN19 | Jednosoban stan, Pobrežje | one-bedroom | Pobrežje | 40 | 450 | 1 | PRAZNO | 3 | furnished | elevator |
| STAN20 | Dvosoban stan, Blok 9 | two-bedroom | Blok 9 | 70 | 550 | 2 | PRAZNO | PRAZNO | furnished | PRAZNO |
| STAN21 | Jednosoban stan sa terasom, City kvart | one-bedroom | City kvart | 53 | 550 | 1 | PRAZNO | 5 | furnished | elevator, terrace |
| STAN22 | Dvosoban stan, iza Delte | two-bedroom | Iza Delte | 56 | 600 | 2 | PRAZNO | 5 | furnished | elevator, parking |
| STAN23 | Luksuzan dvosoban stan sa garažnim mjestom, City kvart | two-bedroom | City kvart | 70 | 850 | 2 | PRAZNO | 3 | furnished | elevator, garage |
| STAN24 | Dvosoban dupleks stan, Blok 9 | two-bedroom | Blok 9 | 64 | 600 | 2 | 2 | 4/6 | furnished | elevator, terrace, air-conditioning |
| STAN25 | Dvosoban stan sa terasom, centar Podgorice | two-bedroom | Centar | 55 | 550 | 2 | PRAZNO | 3 | furnished | terrace |

Grijanje: samo STAN15 (multisplit). Orijentacija: STAN13 jugoistok, STAN16 istok, STAN18 dvorišna.

## Napomene (nejasno ili izvedeno)
- **STAN1**: —
- **STAN2**: Sprat: „visoko prizemlje“ nije cijeli broj sprata → PRAZNO (stoji u opisu). Garažno mjesto je uključeno u cijenu (amenity `garage`, parkingSpaces 1); „parking pod rampom“ kao mogućnost (`parking`). Cijena: „500 €“, period nije napisan; podrazumijeva se mjesečno kao kod svih izdavanja.
- **STAN3**: Namještenost nije navedena → PRAZNO. Dvije terase: amenity `terrace` (površina terasa nije navedena).
- **STAN4**: Terasa 20 m² dodatno uz 40 m² stambenog prostora (`terraceArea` 20). Sprat: „visoko prizemlje“ → PRAZNO. Grad nije napisan; Zabjelo je kvart Podgorice.
- **STAN5**: Grad nije napisan; Pobrežje je kvart Podgorice.
- **STAN6**: Opis kaže „City kvart, Podgorica“.
- **STAN7**: Namještenost nije navedena → PRAZNO. Sprat nije naveden → PRAZNO. Kupatila: u opisu je „kupatila“ (jednina, genitiv) → 1. Balkon (`balcony`), lift u zgradi. Grad nije napisan; Gintaš je u Podgorici.
- **STAN8**: Lux opremljen, 2 lifta.
- **STAN9**: Novogradnja (`new-build`), garažno mjesto uz stan. Grad nije napisan; New City je u Podgorici.
- **STAN10**: Opis kaže samo „stan“ → struktura (broj soba) PRAZNO. `structure` je obavezno polje u bazi i u zod šemi, pa se ovaj stan NE MOŽE sačuvati ni kao nacrt bez izmišljanja podatka. Importer ga preskače uz razlog; dodaje se ručno kroz admin. Lift nije pomenut → bez amenity `elevator`.
- **STAN11**: Novogradnja (`new-build`). Parking pod rampom (`parking`, parkingSpaces 1). Grad nije napisan; Tološi su u Podgorici. Lift nije pomenut.
- **STAN12**: Namještenost nije navedena (pominju se kreveti, „renoviran i komforan“) → PRAZNO. Grad: „u samom centru Podgorice“.
- **STAN13**: Orijentacija: jugoistok. Grad nije napisan; Stari Aerodrom je u Podgorici.
- **STAN14**: Udaljenost od centra: 1,5 km → `distanceToCenterM` 1500 (navedeno u opisu). Garažno mjesto uz stan. Grad nije napisan; City Kej je u Podgorici.
- **STAN15**: Grijanje: „Multisplit sistem grijanja i hlađenja“ (+ amenity `air-conditioning`). Grad nije napisan; „kod Krivog mosta“ je u Podgorici.
- **STAN16**: Orijentacija: istok. Grad nije napisan; Pobrežje je u Podgorici.
- **STAN17**: Grad nije napisan; „kod Krivog mosta“ je u Podgorici.
- **STAN18**: Orijentacija: dvorišna. Grad nije napisan; Pobrežje je u Podgorici. Opis spominje i ubačen novi TV.
- **STAN19**: Grad nije napisan; Pobrežje je u Podgorici.
- **STAN20**: Sprat: „visoko prizemlje“ → PRAZNO. Lift nije pomenut. Grad nije napisan; Blok 9 je u Podgorici.
- **STAN21**: „Dostupan od 1. decembra“: godina nije napisana → `availableFrom` PRAZNO (ne pogađa se datum).
- **STAN22**: Grad nije napisan; „iza Delte“ je u Podgorici.
- **STAN23**: Mogućnost namještanja druge sobe (u opisu). Garažno mjesto uz stan. Grad nije napisan; City kvart je u Podgorici.
- **STAN24**: Dupleks (`kind` duplex), sprat 4 od 6. Kupatila: dva (manje na prvom nivou + jedno na spratu). Garažno mjesto je dodatnih 50 € (nije uključeno u cijenu 600 €; nije amenity). Klimatizovan na oba nivoa. Grad nije napisan; Blok 9 je u Podgorici.
- **STAN25**: Opis kaže „dvosoban stan“. Lift: zgrada BEZ lifta. Namještenost: „potpuno opremljen“ → furnished. Cijena zapisana kao „Cijena 550€“.

## Izostavljeno iz javnih polja (po stanu u izvještaju)
Ulice, brojevi, imena zgrada/investitora, orijentiri po imenu (npr. prodavnice), imena vlasnika. Kvart (npr. Pobrežje, Blok 9, City kvart, Central Point) ostaje kao `district`.

## Naslovne fotografije i redoslijed (korak 2)
Redoslijed je u `scripts/data/stanovi-photos.ts` (indeksi po imenu fajla). Pravilo: naslovna je svijetla fotografija dnevnog boravka u horizontalnom ili najreprezentativnijem kadru; zatim kuhinja, spavaće sobe, terasa/pogled, hodnik, kupatila. Kontakt listovi za pregled: `test-results/stanovi/STANn.jpg` (ignorisano).

| Folder | Naslovna (indeks) | Obrazloženje |
|---|---|---|
| STAN1 | 0 | Svijetao dnevni boravak sa parketom i izlazom na terasu. |
| STAN2 | 2 | Dnevni boravak sa izlazom na terasu, najpotpuniji kadar. |
| STAN3 | 0 | Profesionalna, svijetla fotografija prostranog dnevnog boravka sa kuhinjom. |
| STAN4 | 6 | Svijetao dnevni boravak; noćni snimak terase ide kasnije. |
| STAN5 | 8 | Dnevni boravak sa sofom u prirodnom svjetlu. |
| STAN6 | 6 | Široki kadar uređenog dnevnog boravka u toplim bojama. |
| STAN7 | 0 | Širok kadar dnevnog boravka sa trpezarijom. |
| STAN8 | 5 | Moderan dnevni boravak sa tamnom ugaonom garniturom i akcentima. |
| STAN9 | 6 | Svijetao dnevni boravak sa trpezarijskim stolom. |
| STAN10 | 4 | Najsvjetliji kadar dnevnog boravka (ukupno samo 5 fotografija). |
| STAN11 | 2 | Moderan dnevni boravak sa osvijetljenim stropom. |
| STAN12 | 6 | Prostran dnevni boravak sa velikim prozorima. |
| STAN13 | 6 | Dnevni boravak sa ugaonom garniturom. |
| STAN14 | 5 | Dnevni boravak i trpezarija sa dizajnerskom rasvjetom. |
| STAN15 | 2 | Dnevni boravak i trpezarija u prirodnom svjetlu. |
| STAN16 | 4 | Dnevni boravak sa zelenim foteljama. |
| STAN17 | 5 | Dnevni boravak sa ugaonom garniturom i parketom. |
| STAN18 | 8 | Svijetao dnevni boravak sa ugaonom garniturom. |
| STAN19 | 6 | Svijetao dnevni boravak u novoj zgradi. |
| STAN20 | 3 | Svijetao dnevni boravak sa parketom. |
| STAN21 | 2 | Dnevni boravak sa toplom ambijentalnom rasvjetom. |
| STAN22 | 7 | Dnevni boravak sa otvorenom kuhinjom. |
| STAN23 | 0 | Profesionalna fotografija raskošnog klasičnog dnevnog boravka. |
| STAN24 | 3 | Dnevni boravak sa crvenom kožnom garniturom. |
| STAN25 | 8 | Najsvjetliji dnevni boravak sa plavom sofom. |

## Istaknuti oglasi (najviše 6)
1. **STAN23**: najskuplji, luksuzan stan sa garažom i profesionalnim fotografijama raskošne unutrašnjosti.
2. **STAN8**: lux ponuda na devetom spratu u Central Pointu, moderan namještaj i fotografije visokog kvaliteta.
3. **STAN11**: lux ponuda u novogradnji u Tološima sa uređenim modernim enterijerom.
4. **STAN14**: lux ponuda sa garažom, dizajnerski enterijer i fotografije u dobrom svjetlu.
5. **STAN3**: najsvjetlije, profesionalno fotografisan stan sa dvije terase.
6. **STAN6**: uređen stan sa najboljim kadrovima dnevnog boravka i balkona među običnim ponudama.
