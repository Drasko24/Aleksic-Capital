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
