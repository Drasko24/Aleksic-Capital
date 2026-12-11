# Perf — izvještaj prije/poslije (Faza 2)

Datum: 2026-12-11 · grana `perf` · produkcioni build (`next build` + `next start`), dev baza. „Prije“ = commit `151a0a1`, „poslije“ = `bd02c6c`.
Metod kao u `perf-baseline.md`: Lighthouse mobile (simulirani 4G, CPU 4×); „prije“ je jedan prolaz, „poslije“ medijana tri prolaza (`scripts/perf/lighthouse.mjs`).

## Lighthouse (mobile)

| Stranica | Perf prije → poslije | LCP | CLS | TBT |
|---|---|---|---|---|
| `/` | 72 → **96** (98/96/95) | 3,5 s → 2,85 s | 0 → 0 | 790 → 9 ms |
| `/prodaja` | 100 → **100** | 0,9 → 0,9 s | 0 → 0 | 10 → 7 ms |
| `/izdavanje` | 95 → **95** (95/95/95) | 2,9 → 3,0 s | 0 → 0 | 10 → 8 ms |
| detalj (`lux-jednosoban-stan-tolosi-stan11`) | 96 → **97** | 2,7 → 2,6 s | 0 → 0 | 10 → 9 ms |

Težina početne: 884 → 805 KiB; detalj: 1.063 → 897 KiB.

## Scroll test (390 px, CPU 4×)

Scroll: nijedan long task, nijedan frejm > 50 ms, CLS 0 na sve tri stranice (kao i prije).
Učitavanje: početna 2 long taska (max 92 ms; ranije 1 × 57–60 ms), `/prodaja` 1 × 60 ms, `/izdavanje` 2 × max 59 ms. Ovi zadaci su pri učitavanju, ne tokom scrolla; **kriterijum „nijedan long task > 50 ms“ je ispunjen za scroll, ali ne za učitavanje**. Preostali zadatak od 92 ms na početnoj nije dalje razlagan.

## Šta je urađeno (commit po uzroku)

| Commit | Uzrok |
|---|---|
| `84d89fd` | Zaglavlje: IntersectionObserver + sentinel, histereza, samo transform/opacity |
| `ae54e41` | Hero dnevne teme u HTML-u sa servera; druga tema u idle vremenu / na približavanje prekidaču |
| `793b0a6` | Slike: varijanta 640 px, srcset bez duplikata, portreti tima u tri veličine |
| `2e7a6a5` | Početna na telefonu: dugmad „Otvori u mapama“ i „Pošaljite upit“ ispod mape |
| `bd02c6c` | Test zaglavlja prilagođen sloju pozadine |

## Stavka 4 (render-blocking CSS, polyfilli) — nije mijenjano

- `browserslist`: Next 16 već podrazumijeva moderne browsere (Chrome/Edge/Firefox 111, Safari 16.4); dodatno sužavanje nije bilo potrebno.
- Polyfilli (~14 KiB) su fiksni chunk koji Next ubacuje; nema podešavanja za uklanjanje.
- `experimental.inlineCss` generiše `<style>` elemente, a CSP ima `style-src 'self'`, pa bi ga prekršio. Ne uključuje se bez slabljenja CSP-a.

## Vizuelna provjera

Screenshotovi `151a0a1` vs `bd02c6c` (prag razlike kanala > 8):
- zaglavlje (vrh / skrolovano / nazad, početna i `/prodaja`, 390 i 1440): **identično**;
- početna 768 i 1440, dan i noć: **identično**;
- početna 320 i 390, dan i noć: razlika samo u zoni ispod mape (stavka 7, dugmad premještena).

## Testovi

eslint: 1 greška u ignorisanom scratch fajlu `.artifacts/shot.cjs` (van koda, nije dio repoa) i 1 upozorenje u `docs/security/poc/04-upload-media.poc.ts` (ranije postojeće) · tsc čist · vitest 127/127 · test:db 470/470 · Playwright 79 prošlo, 6 preskočeno.

## Ograničenja

- Lighthouse „prije“ je jedan prolaz; ±3–5 bodova šuma. `/izdavanje` i detalj ostaju na ~95–97 zbog LCP-a (naslovna fotografija); to adresira Faza 3 (blur, prethodno učitavanje).
- Varijanta 640 px za postojeće fotografije još ne postoji (loader pada na postojeću); pravi se u backfill skripti u Fazi 3.

---

# Faza 3 — fotografije oglasa bez vidljivog učitavanja

## Šta je urađeno
| Commit | Stavka |
|---|---|
| `f29f14b` | Migracija `0004_photo_blur` (samo expand: nova nullable kolona `property_image.blur_data_url`). `processImage` pravi 16 px WebP (data URL, ~200–400 B) pri uploadu, importu i seedu. Skripta `npm run photos:backfill` (dry-run podrazumijevano, `-- --apply` za upis, idempotentna) dopunjuje blur **i** varijantu 640 px iz postojećih varijanti, u jednom prolazu. |
| `a053c7a` | Blur kao pozadina `<img>` na karticama, u galeriji i lightboxu (CSS pozadina u `style` atributu; dozvoljeno `style-src-attr`, CSP nepromijenjen). Prethodno učitavanje: `pointerenter`/`touchstart` na kartici učitava naslovnu fotografiju detalja istim `sizes`/`quality`/loaderom (`src/lib/detail-cover.ts`, isti URL kao galerija) i radi `router.prefetch`; na telefonu (<768 px) isto za prve najviše 4 kartice koje uđu u vidno polje. Galerija: susjedne fotografije (±1) u traci i lightboxu učitavaju se unaprijed; prva je i dalje `fetchPriority=high`. Bez preventivnog učitavanja uz `saveData` ili `2g`/`slow-2g`. |

Backfill je primijenjen na **dev bazi** (279 fotografija: blur 279, varijanta 640 px 240; bez promjene postojećih fajlova). Na produkciji se pokreće tek na izričit zahtjev: prvo `photos:backfill` (dry-run), pa `--apply`, zatim restart aplikacije (Data Cache drži stare redove bez blura do restarta / `cache:clear`).

## Mjerenje (produkcioni build, 3 prolaza, medijana)
| Stranica | Perf | LCP | CLS | TBT |
|---|---|---|---|---|
| `/` | 95 (95/95/96) | 2,93 s | 0 | 9 ms |
| `/prodaja` | 100 | 0,90 s | 0 | 7 ms |
| `/izdavanje` | 95 | 3,01 s | 0 | 9 ms |
| detalj | 97 | 2,63 s | 0 | 8 ms |

Scroll test (390 px, 4×): nijedan long task ni frejm > 50 ms tokom scrolla, CLS 0. Long taskovi pri učitavanju: početna 2 (max 105 ms), `/prodaja` 1 (62 ms), `/izdavanje` 1 (67 ms) — nisu u scrollu; pokazuju varijaciju između prolaza (ranije 92 ms) i nisu dalje razlagani.

Blur i prethodno učitavanje ne mijenjaju Lighthouse (to su mjere uočene brzine, ne LCP-a): LCP na `/izdavanje` i detalju je isti jer je LCP naslovna fotografija koja se i dalje učitava preko simulirane mreže. Efekat je u tome da korisnik umjesto praznog okvira odmah vidi zamućenu sliku, a klik na karticu uzima fotografiju iz keša.

## Kriterijumi
- Perf ≥ 90 na sve 4 stranice: **da** (95 / 100 / 95 / 97). CLS < 0,05: **da** (0).
- Nijedan long task > 50 ms u scroll testu: **da**. Pri učitavanju: ne (60–105 ms), obrazloženje gore.
- Klik na karticu → naslovna fotografija detalja iz keša: **da**, Playwright (`prethodno učitavanje…`): hover pokreće zahtjev, detalj koristi isti URL (`currentSrc`), a ponovni zapisi o resursu imaju `transferSize` 0. Uz `saveData` nema dodatnog zahtjeva.
- Izgled: screenshotovi početne (320/390/768/1440, dan/noć) i stanja zaglavlja prije i poslije Faze 3: **identični**.

## Ograničenja
- Blur placeholder se vidi samo dok se fotografija učitava; u headless mjerenju (brz localhost) se jedva može uhvatiti, pa je provjeren kroz CSS (`background-image` na kartici) a ne vizuelno u prelazu.
- Automatsko učitavanje na telefonu ne može se razlikovati od kartične slike kad detalj i kartica traže istu varijantu (480 px na 390 px širine); tada je keš pogodak trivijalan.
- Kartice i galerija prikazuju blur samo za fotografije koje ga imaju (poslije backfilla sve na dev bazi).

## Testovi (kraj Faze 3)
eslint (src, scripts, tests, e2e) čist · tsc čist · vitest 129/129 · test:db 474/474 (uključuje `photos-backfill`, migracioni lanac 0000–0004, contract test koji sada provjerava `blurDataURL`) · Playwright jednom: 83 prošlo, 8 preskočeno (hover testovi na mobilnom, projekti bez zahtjeva).
Usput popravljeno: `scripts/e2e-prepare.ts` briše `.next-e2e/cache`; bez toga, kad se kod nije mijenjao između dva pokretanja, Data Cache je pokazivao na ključeve fotografija iz prethodnog seeda (404 na svim slikama).
