# Session handover — Aleksić Capital

Session 1 (December 2026): initial design and implementation with demonstration data.
**Next session goal:** integrate authentic client content into the existing design. Do not redesign.

## 1. Current implementation status

Implemented and verified locally (production build, `next start`):

| Area | Status |
|---|---|
| Homepage | Split hero → compact search strip → featured listings (6) → latest listings (3) → agency intro → owner CTA → footer |
| Catalog `/prodaja`, `/izdavanje` | Shared implementation; quick filters (city, structure, max price) + accessible filter drawer (price/area ranges, furnishing, amenities); sorting; result count; reset; empty state; pagination (9/page). All state in URL params |
| Detail `/nekretnine/[slug]` | Back/share/save → title, location, price, €/m² → gallery (desktop mosaic, mobile swipe, fullscreen dialog with keyboard + focus restoration) → key facts → description, characteristics, amenities → sticky inquiry panel → related listings; mobile contact bar that hides over the form; statically generated; 404 for unknown slugs |
| Saved `/sacuvano` | localStorage, synced across components/tabs, header counter, empty state, "remove all" |
| About `/o-nama` | Temporary neutral copy, services list, owner section with neutral "pending" frames |
| Contact `/kontakt` | Inquiry form with validation; Instagram link (only verified channel) |
| Inquiry delivery | **Not implemented by design** — no backend. With no agency e-mail configured, the form states "Upit nije poslat". When `agency.contact.email` is set it opens the visitor's mail client (mailto), clearly worded. Never simulates success |
| SEO / a11y | Per-page metadata, canonical URLs, sitemap, robots (**noindex while `demoMode` is on**), skip link, landmarks, labelled controls, native `<dialog>` modals, visible focus, reduced motion |

Checks performed this session: `npm run lint` ✓, `npm run typecheck` ✓, `npm test` (14 unit tests) ✓,
`npm run build` ✓, `npm run test:e2e` (19 passed, 1 mobile-only skip on desktop) ✓, screenshots reviewed at
320/390/768/1024/1440/1920 with no horizontal overflow; interactive states (lightbox, drawer, mobile menu,
location hover, focus) inspected. Not done: real-device/iOS Safari testing, screen-reader testing,
Lighthouse/performance audit, cross-browser (only Chromium).

## 2. Outstanding client information and assets

- [x] Official logo — client PNG integrated as a recolourable mask (`npm run images:logo`); an SVG original would still be preferable
- [ ] Official agency description, way of working, areas covered
- [ ] Owners: names, roles, biographies, portrait photos (and consent to publish)
- [ ] Contact: phone, e-mail, WhatsApp/Viber numbers, office address, working hours
- [ ] Legal name / company registration details for the footer
- [ ] First real listing: verified facts + authentic photographs (see §4)
- [ ] Confirmation of the palette/typography direction (design system is "proposed v1")
- [ ] Decision on inquiry delivery (email service or API) — requires authorisation for a backend
- [ ] Production domain (`NEXT_PUBLIC_SITE_URL`) — deployment deferred

## 3. Where temporary content and demo data live

| What | File | Notes |
|---|---|---|
| Agency name, contact, social, owners, logo, `demoMode` | `src/config/agency.ts` | `null` values are hidden by the UI |
| About + homepage intro copy | `src/content/about.ts` | `isTemporary: true` shows a notice |
| Hero headline/lead | `src/components/home/Hero.tsx` | Draft headline from design system |
| Demo listings (14: 10 sale, 4 rent) | `src/data/fixtures/properties.ts` | All `isDemo: true`, slugs start with `demo-` |
| Real listings | `src/data/listings/index.ts` | Empty array; template in `_example.ts` |
| Cities (filters, search, city photos) | `src/data/locations.ts` | Podgorica, Budva, Tivat, Bar |
| Image registry + provenance | `src/data/images/index.ts`, `provenance.json` | |
| Stock photos | `public/images/{hero,editorial,locations,properties/demo-*}` | Sources: `docs/image-sources.md` |
| UI strings | `src/i18n/me.ts` | |
| Footer demo disclaimer, "Demo oglas" labels, demo notices | driven by `agency.demoMode` / `property.isDemo` | |

## 4. Integrating the first real listing

1. **Photos** — create `public/images/properties/ac-001/` and export photos as WebP, ~1800 px on the long
   side, quality ~80 (e.g. `npx sharp-cli` or reuse the conversion in `scripts/fetch-images.mjs`).
   Name them `01.webp, 02.webp…`; `01` becomes the card cover (works best as a 4:3 living-room or exterior shot).
2. **Provenance** — add one entry per file to `src/data/images/provenance.json`:
   `"properties/ac-001/01.webp": { "width": 1800, "height": 1200, "author": "Aleksić Capital", "credit": "Foto: Aleksić Capital", "license": "Vlasništvo klijenta" }`
   (width/height must be the real pixel size — `node -e "require('sharp')('file').metadata().then(console.log)"`).
3. **Data** — copy `src/data/listings/_example.ts` to `src/data/listings/ac-001-<slug>.ts`, fill in only
   verified facts (omit unknown optional fields), use `clientImage(...)` for photos, `isDemo: false`.
   Import it into the `realProperties` array in `src/data/listings/index.ts`.
   New city? Add it to `src/data/locations.ts` (with an authentic city photo) — filters pick it up automatically.
4. **Verify** — `npm run build`, open `/nekretnine/<slug>`, `/prodaja` (or `/izdavanje`) and the homepage.
   Real listings appear before demos and have no "Demo oglas" label; JSON-LD is emitted for real listings only.
5. **Leaving demo mode** — when enough real content exists, set `demoMode: false` in `src/config/agency.ts`.
   This hides all demo listings, demo notices and the footer disclaimer, and enables search indexing
   (robots/sitemap). Then delete `src/data/fixtures/`, `public/images/properties/demo-*`, their
   `provenance.json` entries and `scripts/image-manifest.json` property entries, and run
   `node scripts/image-sources-doc.mjs`. Update the e2e tests that count demo listings.

Owners: add objects to `agency.owners` (`name`, `role`, `bio[]`, `photo` from `clientImage`-style data under
`public/images/team/`) — the About page switches from placeholder frames to profiles automatically.
Contact: fill `agency.contact` — footer, contact page, detail-page call/WhatsApp buttons and mailto
inquiry delivery appear automatically.

## 5. Remaining tasks for the next session

1. Integrate client info, owners, logo and contact details (§2–3); remove `isTemporary` notices.
2. Add the first real listing (§4); review its photos in card, gallery and lightbox crops.
3. Replace stock hero/editorial photos with authentic ones where supplied (keep "Ilustrativna fotografija"
   captions only for stock images).
4. Re-run the full check suite and screenshot review (390/768/1024/1440/1920, 320 usability).
5. Agree on inquiry delivery (needs explicit authorisation for a backend/email service).
6. Later phases (not started, need approval): database/CMS adapter implementing
   `PropertyRepository` (`src/lib/properties/repository.ts`), admin, authentication, deployment,
   security hardening, additional locales (dictionary structure in `src/i18n/` is ready; no switch shown).

## 6. Assumptions made

- Instagram profile name "Aleksić Capital" (@aleksic_capital.me) confirms the spelling with "ć"; no other
  profile content was used (images not assumed licensed). Profile was reachable only via its public meta tags.
- Initial cities (Podgorica, Budva, Tivat, Bar) are common Montenegrin markets, chosen for demonstration;
  adjust to the agency's actual coverage.
- Demo prices are plausible illustrative values, not market data.
- Rentals are treated as long-term (monthly) leases.

## 7. Homepage hero + header redesign (December 2026) — awaiting approval

Work now proceeds section by section; this section is implemented but **not yet approved**. The design
system document has intentionally not been updated yet.

- Reference: baruhteam.com (fullscreen hero, minimalist transparent header that turns solid on scroll).
- Hero (`src/components/home/Hero.tsx`): one full-viewport photograph (`100svh`), no text; a visually hidden h1.
  `<picture>` art direction: portrait viewports → vertical photo, landscape → horizontal photo; only one file downloads.
- Photos: client originals in `docs/assets/raw/` (unmodified); `npm run images:hero` builds AVIF/WebP widths into
  `public/images/hero/` and `src/data/images/hero-manifest.json`.
- **Switch pair:** `activeHeroVariant` in `src/config/hero.ts` (1–4; pair 4 added from horizontal4/vertical4); focal points per photo in the same file.
- Header (`src/components/layout/SiteHeader.tsx`): wordmark, "Kontakt" outlined action, bare hamburger (menu dialog
  holds all pages + Sačuvano). Homepage: fixed, transparent/white → white/graphite after 8px scroll (300ms).
  Other pages: always white, sticky. `--header-height` is now 72px / 88px.
- Homepage search strip unchanged except it no longer overlaps the hero.
- Screenshots: `docs/screenshots/hero-nav/`.
- Open points: white-on-sky contrast on desktop (logo ≈2:1, contact/menu ≈3:1); vertical photos are only 940px wide.

## 8. Homepage, catalog and detail refinement (December 2026) — awaiting approval

Implemented but **not yet approved**; `docs/design-system.md` intentionally not updated. Screenshots:
`docs/screenshots/refinement/`.

- **Header** (`SiteHeader`): always `position: fixed`; `data-state` transparent/solid, `data-size` full/compact
  after 8px scroll (72→56px mobile, 88→68px desktop; logo and contact action shrink, 300ms, no borders/shadows).
  Non-hero pages render a spacer of the full bar height. Token `--header-height-compact`.
- **Hero** (`Hero.tsx`): photo + search fill exactly one screen (100svh): the photo starts at the top, the search
  panel overlaps its lower edge and ends 24px above the bottom of the screen. Copy revised by the client:
  h1 "ALEKSIĆ CAPITAL" (tracked serif capitals), "REAL ESTATE MONTENEGRO" below it in small tracked capitals,
  then "Nekretnine koje imaju vrijednost. Vaša vizija. Naš prostor." (serif, one line from 768px, two on phones).
  The sentence "Profesionalnost, povjerenje i posvećenost na svakom koraku." was removed at the client's request.
  The text group's centre sits at ~38% of the screen height.
- **Homepage search** (`SearchStrip.tsx`, Taluma reference): Sve | Izdavanje | Prodaja, Grad, Naselje (from data,
  depends on city), Tip (kinds present in data), Cijena do, Pretraži (live count). Single row ≥1024px, 2×2 grid below.
  With "Sve", price options are grouped by offer type and choosing one switches to that type.
  Submits to `/nekretnine` (no-JS GET redirect via `transakcija`), with JS directly to the catalog URL.
- **Catalog**: new `/nekretnine` lists all listings (`CatalogScope = 'sale' | 'rent' | 'all'`); price filters are
  ignored in `all`. New URL params: `naselje`, `tip`, `spratOd`, `spratDo`, `kupatila` (`src/lib/properties/filters.ts`).
  Filter options from `buildFacets` (`src/lib/properties/facets.ts`). `FilterBar`: one row + expandable
  "Više filtera" (desktop), "Filteri" sheet with live count (mobile); removable filter tags (`ActiveFilters`).
- **PropertyCard** (Nova Lux reference): white bordered card, 4:3 photo with offer-type label, title, location,
  area/structure/bathrooms, copper price (+ €/m² for sales), action row. Contact actions come from
  `listingContactActions` (`src/lib/contact`) — only configured channels; until then "Pošalji upit" + "Detalji".
- **Detail page**: back/share/save → large gallery (arrows, swipe, thumbnails, location + counter, lightbox) →
  offer tag, title, location, price, €/m², reference → key-facts strip → O nekretnini, Pogodnosti,
  Detaljne karakteristike (groups from `detailedFactGroups`, empty groups hidden) beside the sticky
  "Zakažite razgledanje" panel → similar listings.
- Not added (out of scope or unsupported by data): listing-code search, map, mortgage calculator, agent identity,
  promotional badges. Inquiry delivery still not implemented (form says so).

## 9. Colour palette refinement (December 2026) — awaiting approval

"Contemporary Mediterranean Luxury" palette applied through the existing tokens in `src/styles/globals.css`
(documented in `docs/design-system.md` §2). Gold (#A88D60) is used as a fill with graphite text; dark bronze
(#806747) for accent text, hovers, selected states and focus. Limestone sections override `--color-accent-strong`
with `--color-accent-on-secondary` for AA contrast. Select chevrons use the shared `--icon-select-chevron` token.
No layout, typography or component changes. Screenshots: `docs/screenshots/palette/`.
- Hero photo: very gentle one-time zoom-in when the page opens (scale 1 → 1.05 over 20s, then holds; transform only,
  clipped by the photo frame). Disabled with `prefers-reduced-motion`. (`Hero.module.css`, `@keyframes hero-zoom`)

## 10. Homepage additions (December 2026) — awaiting approval

- Transaction selector ("champagne frame", `src/components/ui/segmented.module.css`): 1px champagne border and
  separators, active segment champagne with graphite text, inactive white. Used by the homepage search and catalog.
- `OwnersSection` (replaces `OwnerCta` on the homepage; `OwnerCta` still used on /o-nama): charcoal band, photo
  `horizontal3` (client photo, not used in the hero) left, copy + "Oglasite svoju nekretninu" → `/kontakt#upit`.
- `ContactSection`: rows (Kancelarija, Radno vrijeme, Telefon, E-mail, Kompanija), social icons and WhatsApp /
  Viber / map buttons render only from `src/config/agency.ts`. The OpenStreetMap embed (muted with a CSS filter,
  attribution included) appears only when `agency.contact.coordinates` is set — currently null.

## 11. Location panels removed

The homepage "popular locations" panels no longer exist (removed in the demo commit 9355265; `LocationPanels.tsx` deleted as dead code). A city is picked in the homepage search (`Grad`) or the catalog filters and leads to `/prodaja?grad=<city>`; covered by the Playwright test "homepage city search leads to a sale catalog with only that city".
