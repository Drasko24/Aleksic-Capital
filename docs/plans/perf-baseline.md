# Perf — polazno mjerenje (Faza 1)

Datum: 2026-12-11 · grana `perf` (iz `dev`) · **produkcioni build** (`NEXT_DIST_DIR=.next-perf next build && next start -p 3200`), dev baza sa stvarnim uvezenim oglasima. Ništa u kodu sajta nije mijenjano prije ovog mjerenja.

## Metod
- **Lighthouse** (npm paket instaliran van projekta, u scratchpad): mobilni profil, simulirani spori 4G + CPU 4×, samo Performance, po jedno mjerenje po stranici. Jedno mjerenje je šum-osjetljivo (±3–5 bodova); konačno poređenje radi se na više prolaza.
- **Scroll test** `scripts/perf/scroll-test.mjs` (Playwright/Chromium, 390 px, touch, DPR 2, CPU 4×): učitavanje + scroll kroz cijelu stranicu u koracima od 120 px po frejmu; `PerformanceObserver` bilježi `longtask` (>50 ms) i `layout-shift`.
- **Trace** (`startTracing`, 4×) za razlaganje dugih zadataka na početnoj.

## Lighthouse (mobile)
| Stranica | Performance | LCP | CLS | TBT | FCP | Težina |
|---|---|---|---|---|---|---|
| `/` | **72** | 3,5 s | 0 | **790 ms** | 1,1 s | 884 KiB |
| `/prodaja` | 100 | 0,9 s | 0 | 10 ms | 0,9 s | 352 KiB |
| `/izdavanje` | 95 | 2,9 s | 0 | 10 ms | 1,1 s | 845 KiB |
| `/nekretnine/lux-jednosoban-stan-tolosi-stan11` | 96 | 2,7 s | 0 | 10 ms | 1,1 s | 1.063 KiB |

(`/prodaja` je brza jer katalog trenutno ima malo prodajnih oglasa i nema slika iznad prvog ekrana; nije dokaz da je katalog „riješen“.)

## Scroll test (390 px, CPU 4×)
| Stranica | Visina | Long taskovi pri učitavanju | Long taskovi pri scrollu | Frejmovi >50 ms | CLS |
|---|---|---|---|---|---|
| `/` | 9.815 px | 1 (60 ms) | **0** | 0 (p95 18 ms) | 0 |
| `/prodaja` | 1.635 px | 1 (57 ms) | 0 | 0 | 0 |
| `/izdavanje` | 5.966 px | 1 (60 ms) | 0 | 0 (p95 18 ms) | 0 |

**Zaključak:** tokom samog scrolla u headless Chromiumu nema long taskova ni layout shifta. Scroll-„trzanje“ koje se može vidjeti na stvarnom telefonu ovim testom se ne reprodukuje (nema GPU rastera, nema stvarnog dekodiranja velikih slika, sintetički scroll). Mjerljivi problemi su u **učitavanju**, ne u scrollu.

Trace početne (4×): dva zadatka ~66–68 ms — (a) Layout 31 ms + Style 25 ms + parse 8 ms (747 DOM čvorova, stranica visoka ~9.800 px), (b) izvršavanje glavnog klijentskog chunka `092r…js` (71 KiB, 27 KiB neiskorišćeno, 14 KiB legacy polyfillova) 67 ms. Lighthouse-ov simulirani TBT od 790 ms je pojačan simulacijom; stvarni zadaci su ~65 ms.

## Top 5 uzroka (po uticaju na mjerljive brojke)
1. **Početna: LCP 3,5 s, od toga ~305 ms „resource load delay“.** Hero `<picture>` ne postoji u HTML-u; ubacuje ga inline skripta u parsiranju (`HeroMedia`), pa preload skener ne vidi sliku („request is discoverable in initial document: false“). Dodatno su dva render-blocking CSS-a (~290 ms procijenjene uštede).
2. **Početna: TBT/Performance 72.** Jedan klijentski chunk od 71 KiB (React/Next runtime + `SearchStrip` s indeksom filtera, header, tema…) hidrira cijelu stranicu odjednom; 27 KiB neiskorišćenog JS-a i 14 KiB nepotrebnih polyfillova (`Array.prototype.at` i sl.). Cijela početna (747 čvorova, ~9.800 px) se stilizuje i raspoređuje odjednom — nema `content-visibility`.
3. **Neodgovarajuće slike.** (a) Portreti tima (`/images/team/*.webp`, prikaz 96×128 px) idu kroz prilagođeni loader koji vraća originalni fajl bez promjene veličine: 116 KiB + 61 KiB na svakom detalju (Lighthouse: ~458 KiB moguće uštede na detalju). (b) Kartice: loader ima samo 480/960 px varijante, pa telefon (92vw × DPR 2 ≈ 720 px) uvijek povlači 960 px (~40–100 KiB po kartici); `srcset` ima 12 stavki koje pokazuju na 2 fajla. (c) Noćni hero (79 KiB) se zagrijava na `load` i takmiči sa ostatkom; `logo-mask.png` 33 KiB ide na svaku stranicu.
4. **Nema blur placeholdera za fotografije oglasa** — kartice, galerija i detalj se pune „iz praznine“ (vidljivo učitavanje; predmet Faze 3). Nema ni prethodnog učitavanja naslovne fotografije detalja pri hoveru/dodiru.
5. **Zaglavlje (nije izmjereno kao problem, ali je teoretski rizik).** `scroll` listener je već `passive` i radi preko `useSyncExternalStore` (re-render samo na prelazu praga od 8 px), ali tranzicije animiraju `height` (`.inner`, `Wordmark`) i `filter: drop-shadow` na 4 elementa — svojstva koja nisu `transform`/`opacity`. Nema `backdrop-filter` ni sjene na sticky zaglavlju. Scroll test ne pokazuje trošak; promjena je jednokratna pri prelasku praga.

## Ostalo pregledano u kodu (bez nalaza)
- Scroll listeneri: samo `SiteHeader` (passive) i `onScroll` na trakama galerije (swipe, indeks slajda).
- `backdrop-filter`, `will-change`: nema ih. `transition: all`: nema. Ostale tranzicije su `background-color`/`color`.
- Slike sa `next/image` uvijek imaju `fill` + okvir sa `aspect-ratio` ili `width/height`; CLS = 0 na svim mjerenim stranicama.
- 31 klijentska komponenta (od toga ~20 javnih); većina je opravdana (forme, filter, galerija, sačuvano).
