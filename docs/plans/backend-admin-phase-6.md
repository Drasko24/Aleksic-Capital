# Faza 6: admin fotografije, izvještaj

Svi izlazi su u `docs/plans/raw/phase-6-*.txt`. **iPhone test (Photos i Files) NIJE izvršen: „pending manual verification“.**

## Prije faze 6
1. **tsconfig**: nije bila potrebna izmjena. Faza 5 je već upisala sve distDir-ove (`.next-test`, `.next-e2e`, `.next-nodb`) u `include`, u formatu koji Next sam piše, pa ga builda više ne mijenjaju. Provjereno poslije pune runde (test:db gradi `.next-test`, Playwright `.next-e2e`, ručni build `.next-nodb`): `git status` ne pokazuje `tsconfig.json`. Snimci iz e2e testova su dirali tracked PNG-ove faze 5; sada idu u ignorisani `test-results/` (osim uz `E2E_SHOTS_DIR`).
2. **Admin e2e na mobilnom**: `e2e/admin-flow.spec.ts` radi u projektima `desktop-flow` i `mobile-flow` (touch, `tap()`): novi nacrt, izmjena, fotografije, objava, arhiviranje, 320 px. Prijava je jedna, preko UI-ja na mobilnom viewportu (`e2e/auth.setup.ts`), jer je limit prijava 5/min po IP-u. Admin tok se izvršava tek poslije ostalih projekata: objavljuje i arhivira oglase u zajedničkoj bazi, a javni specovi tvrde brojeve oglasa (prvi pokušaj je zbog toga pao, vidi „Odstupanja“). `e2e/admin.spec.ts` ostaje samo za desktop: mijenja viewporte unutar testa i pravi snimke 390 do 1440.
3. **Caddy `tls internal`**: `docker pull caddy:2-alpine`, test prošao (`raw/phase-6-caddy.txt`: 6 prošlo, 1 preskočen). Preskočen je samo preduslov „CI=true“, koji se izvršava kad je `CI` postavljen.

## Isporučeno
- **Upload**: `POST /api/admin/photos?propertyId=<id>&uploadId=<uuid>`, tijelo = bajtovi jednog fajla. Redoslijed: Origin + sesija (`adminRoute`), parametri, `Content-Length` (411 bez njega, 413 preko 15 MB), pretprovjera (oglas postoji, ima mjesta, uploadId već obrađen), slot u redu (jedna istovremena obrada, do 4 čekaoca, čekanje najviše 45 s, inače 503 + `Retry-After: 3`), tek tada čitanje tijela sa tvrdim limitom 15 MB i timeoutom 120 s. Zatim obrada (`processImage`) i `addPhoto`. Poslije uspjeha `revalidateTag(tag, { expire: 0 })` (Next 16 docs, `revalidateTag.md`: opcija za Route Handler, gdje `updateTag` ne postoji).
- **Server Actions** (`photo-actions.ts`): `reorderPhotosAction`, `setCoverAction`, `deletePhotoAction`, sa `updateTag` poslije commita. Ulaze u `ACTION_ACCESS` (nivo admin).
- **Servis** (`admin-photos.ts`): svaka mutacija je jedna transakcija sa zaključanim redom oglasa (`FOR UPDATE`) i audit zapisom (`property.photo_added`, `photo_deleted`, `photos_reordered`, `cover_changed`, `photo_files_cleanup_failed`).
- **Limiti**: 40 fotografija po oglasu, 15 MB po fajlu, 50 MP po originalu (`MAX_INPUT_PIXELS` smanjen sa 64 na 50 MP).
- **Idempotentnost**: `storage_key` se izvodi iz klijentskog `uploadId`, pa `UNIQUE(storage_key)` pretvara ponovljen zahtjev u postojeći red (200, `duplicate: true`). Bez promjene šeme.
- **Brisanje fajlova tek poslije commita** (i pri brisanju nacrta, koje kaskadno briše redove); neuspjeh se bilježi (log + audit), korisnik dobija upozorenje, fajlovi ostaju kao orphan.
- **Rollback uploada**: ako upis ne uspije (limit, oglas obrisan, greška baze) ili pukne djelimičan upis varijanti, varijante se brišu, osim ako je ključ u međuvremenu upisao paralelni ponovljeni zahtjev.
- **Objava**: uslov „najmanje jedna fotografija“ je već bio u kodu (`publicationBlockers`); upload ga otključava. Poruka više ne govori „stiže u narednoj fazi“.
- **Brisanje posljednje fotografije**: ZABRANJENO za objavljen oglas (objavljen oglas bez fotografije krši uslov objave; provjera je pod istim zaključanim redom kao objava i druga brisanja, pa ni konkurentni zahtjevi ne mogu isprazniti oglas). Dozvoljeno za nacrt i arhiviran oglas.
- **UI** (`PhotoManager`): „Dodaj fotografije“ (višestruki izbor, `accept` JPEG/PNG/WebP), red slanja jedan po jedan, progres po fajlu (XHR), statusi, „Ponovi“ (isti uploadId) i „Ukloni iz spiska“, kartice sa Gore/Dolje, Naslovna, Obriši (dijalog potvrde). Dodir: dugmad min. 44×44 px (provjereno u e2e na telefonu). Redosljed nije drag-and-drop nego dugmad, zbog pouzdanosti na dodir. Klijent: najviše 4 automatska ponavljanja na 503 (poštuje Retry-After, 1 do 10 s) i 2 na prekid veze; sve sa istim uploadId. `crypto.randomUUID` se ne koristi (ne postoji preko `http://<LAN IP>`).
- **`scripts/orphans.mjs`** (`npm run photos:orphans`): dry-run podrazumijevano; `--delete` briše; minimalna starost 60 min (`--min-age-minutes`, ne manje od 5) štiti aktivne uploade; samo `properties/<id>/<uuid>-<w>.webp` i `.tmp` ostaci; simboličke veze se ne prate; realpath mora ostati u `<UPLOADS_DIR>/properties`; odbija `/`, home i direktorijum bez `properties/`; ključ se neposredno prije brisanja ponovo provjerava u bazi. Pokrenut dry-run nad dev bazom: 228 fajlova, 0 orphan, 0 nedostaje.
- **`npm run dev:lan`** (`scripts/dev-lan.mjs`): vidi dolje.

## Dokazi
| Zahtjev | Dokaz |
|---|---|
| 14 MB prolazi, preko limita odbijeno | `photos-http`: JPEG 22 MP od ~14 MB (pravi original klijenta, povećan jer kodiranje na izvornoj rezoluciji daje samo 6 do 7 MB) daje 201, 5 varijanti, služi se kroz `/media`, bez EXIF. 15 MB + 1 bajt: 413 bez obrade. |
| Konkurentno prekoračenje limita | 40 fotografija: 10 paralelnih na oglasu sa 37 prođe tačno 3, 7 dobije `photo_limit`, pozicije 0..39 bez rupa, fajlovi samo prihvaćenih. 6 paralelnih >15 MB: svi 413. 4 paralelne slike 52 MP: svi 400 `too_many_pixels`. |
| 5 paralelnih uploada pravih 12 MP | `raw/phase-6-memory.txt`: pet JPEG-ova 4000×3000 (1.9 do 4.3 MB, izrezani iz originala klijenta), svi 201. **Peak RSS servera (proces + djeca) 545 MB** pri baznoj liniji od 545 MB (server je zagrijan prethodnim testovima, pa je razlika mala). Preljev reda: 10 paralelnih daje 5×201 i 5×503 sa `Retry-After: 3`; ponavljanje odbijenih sa istim uploadId uspijeva, ukupno 10 fotografija bez duplikata. Nijedan 5xx osim 503. |
| Idempotentnost | Servis: isti uploadId dvaput i 6 paralelnih daje 1 red, 3 fajla, 1 audit. HTTP: 201 pa 200 `duplicate`. |
| Rollback | CHECK pad upisa, pad drugog fajla (rename na direktorijum), hook koji pukne poslije prve varijante, nepostojeći oglas: ni fajlova ni redova. |
| Neuspjelo brisanje fajlova poslije commita | `removeFiles` sa padom: red ostaje obrisan, ishod `false`, audit `photo_files_cleanup_failed`, fajlovi ostaju (orphan). |
| Posljednja fotografija objavljenog oglasa | Servis i HTTP: `last_photo`; 5 krugova × 4 konkurentna brisanja posljednje dvije: tačno jedno uspije. |
| Objava otključana, prvi javni zahtjev | HTTP: bez fotografije objava odbijena, sa njom prolazi; prvi javni zahtjev poslije uploada sadrži novu fotografiju, poslije naslovne novi redosljed, poslije brisanja je nema (ni na disku). |
| Audit za sve uspješne mutacije | `photo_added` ×2, `cover_changed`, `photos_reordered`, `photo_deleted`; odbijeno brisanje nije upisano. |
| Svaki novi handler/Action ulazi u matricu | Otkrivanje iz fajl-sistema. Mutacioni dokaz: bez `deletePhotoAction` u `ACTION_ACCESS` test pada (`raw/phase-6-matrix-mutation.txt`). Matrica za handler prihvata 400 ili 501 kao „stigao do handlera“. |
| orphans | `tests/server/orphans.test.ts` (6): referencirani, orphan, premladi, nedostaje, tuđi fajlovi, veze, ključ upisan u međuvremenu, izvan storage-a, opasni korijeni, CLI (bez DATABASE_URL izlaz 1, bez ispisa tajni). |

### Potvrđeni dokazi faze 5
- **Origin sa drugom šemom**: faza 5 je to vodila kao ograničenje Nexta (Server Actions porede samo host). Sada je zatvoreno: `adminAction`/`ownerAction` traže tačan origin (šema + host + port) iz `BETTER_AUTH_URL` i `BETTER_AUTH_TRUSTED_ORIGINS` i bez njega bacaju `AccessDeniedError` (provjera ide poslije autentifikacije, pa gost i dalje dobija redirect). Dokazano na pravom `next start` (`photos-http`), u matrici (null, tuđi, druga šema) i kroz Caddy (`caddy-tls.test.ts`: `http://localhost:8443` odbijen bez upisa, `https://` prolazi; raniji test koji je fiksirao staro ponašanje je zamijenjen). Posljedica: u svakom okruženju `BETTER_AUTH_URL` mora biti tačan javni origin.
- **DB transakcija i audit, Data Cache izolacija, publication gate**: testovi faze 5 nisu ponavljani i u punoj rundi su zeleni; gate je dodatno pokriven kroz stvarni upload.

## Provjere koje su stvarno izvršene
- `eslint .` i `tsc --noEmit`: exit 0 (`phase-6-static.txt`).
- `vitest run`: 90/90 (`phase-6-unit.txt`).
- `test:db`: 273 prošlo, 1 preskočen (CI preduslov Caddy testa), 24 fajla (`phase-6-test-db.txt`).
- `next build` sa zaustavljenim db kontejnerom: exit 0 (`phase-6-build-no-db.txt`); kontejner ponovo pokrenut.
- Playwright (`--reporter=line`): 55 prošlo, 6 preskočeno (admin.spec na mobile projektu, razlog gore), exit 0 (`phase-6-playwright.txt`). Pokretan je više puta tokom rada (greške ispod); izlaz je zadnje zelene runde.
- Vizuelno pregledani snimci `raw/phase-6-screens/fotografije-390.png` i `-1440.png`. Raspored je čitljiv, bez prelijevanja. Na 1440 je u snimku cijele stranice fiksno zaglavlje preko naslova (artefakt snimanja). Poslije snimaka sam mrežu kartica suzio na `minmax(10rem, 1fr)` (dvije kolone na telefonu); taj snimak nije ponovo pregledan, ali e2e (overflow, touch ciljevi) je prošao poslije izmjene.

## Odstupanja i ograničenja
- **Sirovo tijelo umjesto `multipart/formData`** (§15.B pominje `formData()`): parametri idu u URL, pa se oglas, limit i duplikat provjeravaju PRIJE čitanja tijela, a tijelo se čita sa tvrdim limitom. Obavezan je `Content-Length`.
- **Ranni odgovor bez čitanja tijela** (409, 503, 404): Node `fetch` u testu je dobio statuse i uz tijelo od 12 MP. **Ponašanje preglednika (Safari/Chrome XHR) nije provjereno**; ako bi prekinuta veza maskirala status, klijent ponavlja sa istim uploadId i dobija isti odgovor.
- Fotografije u testovima nisu iz telefona: 12 MP JPEG-ovi su izrezani iz originala klijenta (docs/assets/raw, 16 do 19 MP) i kodirani pri q95, 14 MB fajl je povećan original. Za pravu iPhone fotografiju vidi ručni test.
- RSS: bazna linija servera je ~545 MB (zagrijan), pa apsolutni vrh služi kao mjera, ne priraštaj.
- Nema uređivanja alt teksta (automatski „<naslov>, fotografija N“) i nema drag-and-drop.
- Admin snimci na 1920 px i ručna provjera na uređaju nisu rađeni.
- Dev baza/storage: e2e i testovi ostavljaju audit redove koje `ac_app` ne može obrisati.
- Prvi pokušaji e2e su padali: (a) uvoz `auth.setup.ts` iz spec fajla nije dozvoljen, (b) javni specovi tvrde „14 oglasa“ pa su ih paralelni admin tokovi kvarili (riješeno redoslijedom projekata), (c) brisanje stavki iz živog spiska u petlji.

## Ručni iPhone test (pending manual verification)
1. Na Macu u istoj Wi-Fi mreži: `LAN_IP=<privatna adresa Maca> npm run dev:lan` (npr. `ipconfig getifaddr en0`; ako `LAN_IP` nije postavljen, skripta pokušava autodetekciju, može i u `.env.local`). Dev baza mora raditi (`npm run db:up`).
   - Skripta odbija `NODE_ENV=production` i adrese koje nisu privatne, vezuje `next dev` na `0.0.0.0`, postavlja `BETTER_AUTH_URL=http://<LAN_IP>:3000` i `BETTER_AUTH_TRUSTED_ORIGINS=http://localhost:3000,http://<LAN_IP>:3000` samo za taj proces i dodaje `allowedDevOrigins`. Kolačić, Origin i auth pravila se ne slabe; produkcija se ne dira. Vatrozid macOS-a može tražiti dozvolu za dolazne veze.
2. Na iPhone-u u Safariju otvorite `http://<LAN_IP>:3000/prijava`, prijavite se, otvorite oglas (nacrt) i idite na „Fotografije“.
3. **Photos**: „Dodaj fotografije“, izaberite „Photo Library“, označite više fotografija (uključujući jednu iz Portrait/Live i jednu veću od ~10 MB), potvrdite. Očekivano: svaka kartica dobije progres pa „Gotovo“, fotografije se pojave na kartici u ispravnoj orijentaciji.
4. **Files**: isto, birajte „Choose Files“ i izaberite JPEG iz Files (iCloud Drive ili On My iPhone). Zabilježite ako iOS ponudi HEIC; očekivano je da je `accept` bez HEIC-a natjera na konverziju u JPEG, ili da klijent/server odbije HEIC jasnom porukom. **Ovo se mora potvrditi na uređaju.**
5. Provjerite: Gore/Dolje, „Naslovna“, „Obriši“ (dijalog), „Objavi“ čim postoji fotografija, ponovljeno slanje poslije gašenja Wi-Fi-ja usred uploada („Ponovi“ ne pravi duplikat).
6. Ako nešto ne radi, pošaljite tačnu poruku sa kartice i koji ste izvor koristili (Photos ili Files).
