# Session handover — Aleksić Capital

Session 1 (December 2026): initial design and implementation with demonstration data.
**Next session goal:** integrate authentic client content into the existing design. Do not redesign.

## 1. Current implementation status

Implemented and verified locally (production build, `next start`):

| Area | Status |
|---|---|
| Homepage | Split hero → compact search strip → featured listings (6) → popular locations (4 photo panels, live counts) → agency intro → owner CTA → footer |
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

- [ ] Official logo (SVG preferred) — currently a text wordmark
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
| Cities / location panels | `src/data/locations.ts` | Podgorica, Budva, Tivat, Bar |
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
