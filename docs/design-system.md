# Aleksic Capital — Design System

Status: proposed v1, pending client assets and visual validation. This document defines the initial visual direction, not a claim of approved client branding.

## 1. Creative direction
**Contemporary Architectural Editorial** — architectural precision, warmth, restrained sophistication and efficient property discovery. The site should work equally well for affordable rentals and high-value sales. Photography and typography lead; decoration is secondary.

Reference principles: The Modern House, Fantastic Frank and Kinfolk. From the supplied Nova Lux Invest references, retain property information hierarchy, galleries and contact access. From Prego, retain stronger architectural composition. From the location references, retain tall photographic navigation and image-lightening hover. Avoid oversized floating search cards, intrusive widgets and blurred white overlays.

## 2. Color tokens
**Contemporary Mediterranean Luxury** palette, approved by the client (December 2026). It replaces the earlier "Architectural Sand" palette (terracotta accent). Neutrals stay dominant; gold supports the hierarchy and never competes with photography. Tokens live in `src/styles/globals.css` (`:root`); components use semantic tokens only — never raw HEX values.

| Name | HEX | Token | Usage |
|---|---|---|---|
| Warm Ivory | #F7F5F0 | `--color-background` | Page and section backgrounds, catalog and detail pages, light neutral surfaces |
| Natural Limestone | #E8E3D9 | `--color-surface-secondary` | Secondary sections (agency intro, services, footer), unselected segmented controls, subtle contrasting surfaces |
| Deep Charcoal | #202421 | `--color-foreground` | Text, headings, icons, selected segmented option, primary buttons, dark sections |
| Muted Champagne | #A88D60 | `--color-accent` | Primary brand accent as a **fill**: search button, count badges, decorative rules |
| Dark Bronze | #806747 | `--color-accent-dark` (`--color-accent-strong`) | Accent **text** (prices, eyebrows, active menu link), gold button hover, saved/selected indicators, focus ring |
| Warm Stone | #706D65 | `--color-muted-foreground` | Secondary text, metadata, filter labels |
| Pure White | #FFFFFF | `--color-surface` | Cards, search panel, filter band, hero text and transparent-header elements |

**Derived, contrast-checked tokens** (not dominant colours; needed only where a base colour fails WCAG AA):

| Token | Value | Purpose | Contrast |
|---|---|---|---|
| `--color-muted-on-secondary` | #5F5C55 | Secondary text on Limestone | 5.22:1 |
| `--color-accent-on-secondary` | #745E42 | Accent text on Limestone and notices (sections override `--color-accent-strong` with it) | 4.80:1 / 5.03:1 |
| `--color-muted-on-dark` / `--color-accent-on-dark` | #BDB8AD / #C9B48C | Text on Charcoal | 7.95:1 / 7.78:1 |
| `--color-border` / `--color-control-border` | #D6D0C5 / #89867E | Decorative hairlines / input boundaries | — / 3.34:1 |
| `--color-primary-hover` / `-active` | #363B37 / #141714 | Charcoal button states | — |
| `--color-secondary-hover`, `--color-notice-bg`, `--color-disabled-*` | see CSS | Neutral interaction and notice surfaces | — |
| `--color-error` / `--color-success` | #9B2C1F / #3F6B4B | Semantic feedback (unchanged, never replaced by brand colours) | 6.95:1 / 5.64:1 |

**Button and accent combinations**
- Primary: Charcoal background, Ivory text (14.43:1); hover `--color-primary-hover`.
- Gold (search "Pretraži", count badges): Champagne background with **Charcoal** text and icons (4.97:1). Hover/active: Dark Bronze with **white** text (5.32:1). White text on Champagne is not allowed (3.16:1).
- Secondary: transparent/neutral surface with `--color-control-border`; hover `--color-secondary-hover`.
- Selected segmented option: Charcoal with Ivory text; unselected: Limestone with Charcoal text.
- Focus: 2px Dark Bronze outline (4.88:1 on Ivory); on dark surfaces `--color-focus-ring-on-dark`.

**Champagne and bronze — do / don't**
- Do: use Champagne for one primary action per view and small decorative rules; use Dark Bronze for accent text, prices and selected states.
- Don't: Champagne text on light surfaces (2.90:1), white on Champagne, gold section backgrounds, metallic gradients, gold hero text or gold header elements, black-and-gold styling.

**Accessibility**: WCAG AA — 4.5:1 for normal text, 3:1 for large text and non-text UI (icons, focus rings, input boundaries). Functional image scrims (graphite at reduced opacity) are allowed for legibility over photographs; no decorative gradients.

### Night theme — Midnight Mediterranean
Selectable with the moon/sun toggle in the header (default: day). Same semantic tokens, redefined under `:root[data-theme='night']` in `src/styles/globals.css`; components never use raw hex values.

| Role | Token | Night value |
|---|---|---|
| Main background | `--color-background` | #0C1420 |
| Secondary background (also permanently dark bands: footer, owners, location panels via `--color-dark-surface`) | `--color-surface-secondary` | #131F2D |
| Cards, elevated surfaces | `--color-surface` | #1B2938 |
| Primary text | `--color-foreground` / `--color-on-dark` | #F7F5F0 |
| Secondary text | `--color-muted-foreground` | #A5ADB7 |
| Primary champagne (accent, primary button fill, accent text) | `--color-accent` / `--color-primary` | #C5AA78 |
| Secondary champagne (hover, accent borders) | `--color-accent-dark` | #A88D60 |
| Borders, separators | `--color-border` | #2D3C4D |
| Primary button text | `--color-on-primary` | #0C1420 |

Rules: `--color-primary` / `--color-on-primary` is the primary action pair (day: graphite / ivory); `--color-dark-surface` is for bands that stay dark in both themes — never use `--color-foreground` as a fill. Input boundaries use `--color-control-border` (#66768A, 4.1:1). No pure black, blue accents or heavy shadows. The first-paint theme is applied by an inline script in `layout.tsx` (key `ac:theme:v1`); the cross-fade runs only on user toggles.

## 3. Typography
Preferred display: Instrument Serif, regular and italic selectively. Preferred UI/body: Manrope, weights 400–700. Verify licensing and actual glyph coverage for č ć š ž đ (including uppercase); choose and document a compatible fallback if needed. Prefer local font assets and font-display: swap.

| Role | Desktop | Mobile | Line height |
|---|---|---|---|
| Hero | 64–84px | 44–54px | 1.02–1.12 |
| Section heading | 42–56px | 32–40px | 1.1–1.2 |
| Subheading | 26–32px | 24–28px | 1.2–1.3 |
| Property title | 18–21px | 18–20px | 1.3 |
| Body | 15–17px | 15–16px | 1.5–1.7 |
| Metadata | 12–14px | 12–14px | 1.4–1.5 |

Use fluid sizes where appropriate. Keep long text around 60–75 characters per line. Prices use sans serif and consistent numerals. Avoid excessive uppercase labels, arbitrary tracking and serif typography on controls.

## 4. Layout and geometry
- Max content width: 1440px; desktop grid: 12 columns where useful. Tablet: 8; mobile: 4. Use fluid layout rather than rigid widths.
- Gutters: mobile 16–24px, tablet 24–32px, desktop 32–64px. Desktop grid gap 24–32px; mobile 16–24px.
- Spacing scale (px): 4, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96, 120. Typical section spacing 64–96px desktop and 40–64px mobile, adjusted to content.
- Radius: 0px editorial surfaces; 2–4px buttons and controls; up to 6px where justified. Circular icon-only controls are permitted when appropriate.
- Avoid card shadows. Use subtle separators and whitespace; shadows only for functional elevation such as menus or dialogs.
- Alternate editorial and functional compositions without forcing every section into the same template.

## 5. Components
### Buttons and links
Primary: graphite background, limestone text. Secondary: transparent or neutral surface, restrained border. Text link: underline or directional arrow. Minimum target size 44px for primary touch interactions. Include hover, focus-visible, active and disabled states. No pill-shaped primary buttons. Use a consistent line-icon family; decorative icons are hidden from assistive technology.

### Forms and search
Labels remain visible; placeholders are examples, not labels. Use near-square fields, consistent heights (approximately 44–48px), readable text and clear error messages. Homepage search is a compact two-row panel (`SearchStrip`). Desktop upper row: tabs (Sve | Izdavanje | Prodaja), Grad, Naselje, Tip (Stan, Kuća, Poslovni prostor, Plac), "Pretraži (N) →"; lower row, below a hairline in `--color-border`: STRUKTURA chips (multi-select, OR; hidden only for Plac) left and CIJENA DO chips (single select) right, plus a discreet "Poništi filtere" text action. Mobile order: tabs → 2×2 grid (Grad, Naselje, Tip, button) → structure chips → price chips (chips last); each chip row scrolls horizontally inside its own container, never the page. Chips: 6px radius, `--color-surface` fill with `--color-border`; selected chips use `--color-accent` with `--color-on-accent` text and a small × to deselect. No new colours. Price chips are maximum prices except the last one of each list (800+ € / 250.000+ €), which is a minimum. Rent chips (300, 350, 450, 600, 800+ €) are shown for Sve and Izdavanje; sale chips (80.000, 120.000, 180.000, 250.000+ €) for Prodaja. Under Sve a rental price narrows results to rentals (the search opens /izdavanje); switching to an incompatible tab resets the price. N is computed from the fixture catalog with the same filter functions as the catalog page; filters travel in the URL (`vrsta`, `struktura=a,b`, `cijenaDo`/`cijenaOd`, `grad`, `naselje`). Advanced filters belong in the catalog. Mobile filters use a labeled accessible drawer or sheet. Preserve filter state in URL. Show result count, reset and useful empty states.

### Header
Approximately 72–88px desktop. Solid state (non-hero pages, scrolled homepage): day — white bar with dark elements; night — #0C1420 bar with ivory elements and a #2D3C4D bottom hairline. Over the hero it is transparent with white elements in both themes. Actions: Kontakt, theme toggle (bare moon icon by day, sun at night), menu. Logo/wordmark left, navigation and clear contact action. Navigation: Naslovna, Prodaja, Izdavanje, O nama, Kontakt; discreet saved-properties access. Mobile menu must be accessible and usable. No unnecessary top bar, floating social buttons or inactive language switch.

### Hero
Theme-aware: the day and night photographs of the same villa (`horizontal4`/`vertical4`, `night1`/`night-vertical`, configured in `src/config/hero.ts`) are stacked and cross-faded by CSS (700ms); horizontal in landscape, vertical in portrait. Listing photos never change with theme.
Asymmetric split: approximately 40–45% text and 55–60% architectural image. Strong serif headline, short copy and one primary action. Draft headline: “Prostor za vaše buduće planove.” Use authentic residential architecture in daylight, natural materials and neutral tones. Avoid full-viewport height and giant floating forms. At mobile widths, intentionally recompose image, heading and search rather than retaining desktop heights.

### PropertyCard
Image-led, no heavy outer container or shadow. Consistent 4:3 image ratio as starting point. Location, meaningful title, area, bedrooms and price; transaction type when needed. Example title: “Dvosoban stan u Central Pointu”. No comma-separated data dump. Use local currency formatting (e.g. 185.000 €, 650 €/mj.) and m². Use a semantic primary link with a separate save button; do not nest interactive elements. Only show status labels supported by data. Three columns desktop, two where tablet width permits, one small mobile. No autoplay or repeated contact buttons on every card.

### Location panels
Four tall photographic panels (approximately 2:3) on desktop when supported by data. Name, actual result count if available and directional arrow over lower image area. Entire panel is a link to filtered catalog. Initial subtle darkening; hover/focus restores natural brightness, image scale 1 to 1.035, slight text/arrow movement, 350–500ms transition. Keep text legible in every state. Mobile: adapt to a two-column or single-column layout according to legibility; no hover-dependent content. No blur or white overlay cards.

### Property gallery and detail
Show title, location and price before the gallery. Desktop: large main image plus supporting images; mobile: swipe gallery. Provide photo count, view-all, keyboard navigation, accessible fullscreen dialog and focus restoration. Do not darken property photos decoratively. Essential characteristics in a compact grid with separators; amenities in a clean list, not colored pills. Description and contact panel form a two-column desktop layout; the contact panel is not sticky. Mobile contact bar may appear on detail pages only, without covering content. Related properties reuse PropertyCard.

### Contact page (Architectural Bento & Elevated Card)
Layout only; colours come from the shared tokens in both themes. A centred 1280px wrapper holds two cards (6px radius, 1px `--color-border`, `--color-surface` fill, no shadow): contact details with the map at its bottom, and the inquiry form. Desktop (≥900px) uses 5fr/6fr columns with equal-height cards; mobile stacks details → form. 80px (`--space-10`) separates the cards from the footer.
- **Details card:** icon tile (6px, bordered, accent icon), small uppercase label, value; hairline separators. Each phone number has discreet WhatsApp and Viber quick actions (`wa.me/<n>`, `viber://chat?number=%2B<n>`, matched by index to `agency.contact`). The static office map (`/images/map`, day and night versions, Google Maps link from the configured coordinates) fills the bottom of the card.
- **Form:** visible labels, outlined fields (`--color-control-border`, 6px, shared focus ring), message 4 rows. Choosing Kupovina or Zakup reveals optional "Željena lokacija" and "Budžet"; they are included in the e-mail body only for those topics. Submit button is full width with a diagonal arrow that nudges on hover. Validation and honest delivery states are unchanged (there is no privacy-consent control in the form yet).
- **Footer:** the contact page uses the same footer as every other page.

### Editorial sections and footer
About: authentic or clearly illustrative image plus concrete text; no generic trust/quality icon cards. Owner CTA: graphite surface, restrained heading, one contact action. Footer: identity, useful navigation, verified contact/social links and legal details when supplied. Avoid fake statistics and oversized empty areas.

## 6. Page compositions
- Homepage: header → split hero → compact search → featured properties (up to six) → popular locations → agency introduction → owner CTA → footer.
- Catalog: title and context → compact filters and advanced filter access → count/sort → property grid → pagination/load more → footer.
- Detail: back/save/share → title/price → gallery → key facts → description/amenities and contact → related listings → footer.
- About, Contact and Saved: same typography, spacing, buttons and navigation; meaningful empty states and no fabricated agency facts.

## 7. Photography and temporary assets
No actual property photos are available yet. Claude may source licensed stock photos or use neutral placeholders. Prefer stock images for hero, editorial and demo listings when feasible. Use authentic geographic images for locations; never substitute unrelated cities. Keep fixtures visibly identified as demonstration data. Stock images must not imply genuine agency inventory or offices.

Suggested local asset structure (adapt to framework): `assets/images/hero/`, `properties/`, `locations/`, `editorial/`, `placeholders/`. Keep image metadata and references in the data layer. Record downloaded image provenance in `docs/image-sources.md`. Verify usage rights individually; use Unsplash, Pexels or Wikimedia Commons when suitable. No competitor scraping or unverified image hotlinks. Optimize WebP/AVIF, responsive variants, explicit dimensions and meaningful alt text. Hero should not be lazy-loaded; below-fold images may be. Use neutral aspect-ratio-preserving placeholders when sourcing fails. Do not invent photos of real listings.

## 8. Motion and accessibility
Default UI transitions 150–250ms; location panels 350–500ms. Animate opacity/transform selectively; avoid layout shifts, scroll hijacking, autoplay and excessive parallax. Respect prefers-reduced-motion. Provide keyboard focus, labeled controls, semantic landmarks, accessible dialog behavior, readable contrast and touch targets. Never rely solely on color or hover for information.

## 9. Responsive QA
Review actual browser screenshots at 390, 768, 1024, 1440 and 1920px; verify 320px usability. Check header, hero composition, typography, search density, image crops, card alignment, gallery, contact panel, filters, focus and overflow. Test hover and touch behavior separately. Correct visual weaknesses before declaring UI complete. Record tooling limitations.

## 10. Explicit anti-patterns
No generic green buttons, black-and-gold luxury clichés, oversized rounded search cards, glassmorphism, decorative blobs, gratuitous gradients/shadows, repetitive three-card feature sections, excessive badges, generic marketing copy, fake statistics/testimonials, autoplay sliders, uncustomized UI-library styling or emoji-heavy property descriptions. Do not confuse minimalism with emptiness. Any exception must have a functional justification and be documented.

## 11. Implementation notes (v1 build, December 2026)
Approved values above are unchanged. These notes record how they were implemented and what was added.

**Tokens** live in `src/styles/globals.css` as CSS custom properties; the palette and its contrast-checked derivatives are documented in §2. The select chevron is a shared data-URI token (`--icon-select-chevron`, stroke = Deep Charcoal) because data URIs cannot read CSS variables.

**Typography**: Instrument Serif (400, normal + italic) and Manrope (400–700) are self-hosted at build time via `next/font` (SIL Open Font License) with `latin` + `latin-ext` subsets and `font-display: swap`. Rendered output was checked for č ć š ž đ and uppercase forms (Č, Š, Ž) in headings and UI; no fallback font was needed. Display serif is used for h1/h2, location names and the wordmark only; card titles, prices and all controls use Manrope.

**Documented exceptions**
- Small dark labels on photographs ("Ilustrativna fotografija", gallery counter) use a 66–72% graphite fill for legibility — functional, not decorative.
- Location panels use the functional bottom scrim (`--scrim-bottom`) plus brightness(0.8) at rest; hover/focus restores brightness(1).
- "Demo oglas" and status ("Rezervisano") card labels are data-driven and are the only badges used.
- Hero/editorial imagery is stock and labelled "Ilustrativna fotografija" until authentic photography is supplied.

**Breakpoints**: 640 (2-col cards), 768 (tablet facts/footer), 900 (gallery mosaic), 1024 (desktop header, split hero, 3-col cards, two-column detail layout), 1100 (single-row key facts).


## Catalog and filters (December 2026)
- **Filter bar (desktop):** offer tabs (Sve | Izdavanje | Prodaja, no counts), hairline-separated Grad, Naselje, Struktura (hidden for Plac) and Cijena fields with the small-caps label above the value (same pattern as the homepage search), and "Svi filteri (N)" where N is the number of active filters. Active filters appear as removable 6px chips beneath the bar; the bar never grows. Price presets follow the offer type; under Sve price is disabled.
- **Single result count:** one "N nekretnina" line above the grid (with a compact, secondary sort select). No counters on tabs or in the page header.
- **Drawer / sheet (`FilterDrawer`):** 420px right slide-over ≥1024px, bottom sheet with 12px top corners below. Four sections separated by `--color-border` hairlines: Lokacija (Grad, Naselje, Tip: Stan/Kuća/Poslovni prostor/Plac), Struktura i površina (segmented Sve | Garsonjera | 1.0 | 2.0 | 3.0 | 4+ with multi-select, area, Sprat chips, Kupatila), Budžet, Dodatne pogodnosti (Namještenost chips, amenity toggle cards with icons). Changes are a draft applied only by "Prikaži N nekretnina →"; Escape, the backdrop and × discard. Background scroll is locked without moving the page; footer is fixed and respects safe-area insets; "Poništi sve" is an underlined text link. Exit animation is skipped with reduced motion.
- **Ranges:** desktop shows a divided frame `[ Od | Do ]` per range; below 1024px presets (rent Do 350 / 350–500 / 500–800 / 800+ €; sale Do 80.000 / 80.000–120.000 / 120.000–180.000 / 180.000+ €; area Do 45 / 45–70 / 70–100 / 100+ m²) with a discreet "Prilagođeni raspon" link that reveals the frame. Custom values from the URL stay visible. Presets live in `filterPresets.ts`.
- **Floor chips:** Prizemlje (0), 1–3. sprat, Viši spratovi (4+), Penthouse. Penthouse maps to the property kind, never to a floor number.
- **Applicability:** `typeSupports()` / `dropInapplicable()` in `lib/properties/filters.ts` hide and clear filters that do not apply (plots: structure, floor, furnishing, bathrooms, amenities; houses: floor). Used by the homepage search, catalog filtering and the drawer, so counts agree everywhere.
- **Listing cards (catalog):** `PropertyCard variant="editorial"` keeps the homepage surface card (`--color-surface`, 1px `--color-border`, 6px radius, contact-action row) so listings stay distinct from the page background; only the text hierarchy differs: location in small caps, serif title, facts, price.

## Property detail page (December 2026)
- **Gallery:** one list of photographs, two presentations (each photograph is a single `<img>`, requested once; the first is the prioritised image). From 1024px it is an asymmetric 1 + 4 bento grid (60/40, 8px gaps, fixed clamp height); 1–4 photographs adapt the layout, photographs are never duplicated. "Sve fotografije (N)" (N = real count) sits bottom-right on the last tile; every tile opens the lightbox at its photograph. Below 1024px (the 60/40 grid is too cramped on tablets) it is one swipeable photograph with counter, arrows from 640px and "Sve fotografije"; no thumbnail row, no stacked photos.
- **Header:** left status (PRODAJA / IZDAVANJE in accent small caps), serif title, location; right price and price per m². Below it a single specification strip between hairlines with icons: površina, struktura, sprat, namještenost, plus spavaće sobe and kupatila when known (2 columns on phones). These values are not repeated in "Detaljne karakteristike".
- **Layout:** 65/35 columns ≥1024px; both columns scroll naturally with the page and are top-aligned (the inquiry card keeps its own height and is not stretched or sticky). Single column on mobile (the mobile contact bar stays).
- **Amenities:** tiles with an icon and label on `--color-surface-secondary`. **Detaljne karakteristike:** only additional, data-backed facts (vrsta, šifra, godina, energetski razred, terasa, orijentacija, stolarija, grijanje, parking, uslovi zakupa); optional fields `orientation`, `joinery`, `energyClass` on `Property`.
- **Agent card:** `Property.agentSlug` selects a member of `agency.team` (photo, name, role). Without an assignment the card shows the agency team portraits and name — agents are never picked at random. Working hours come from `agency.contact.workingHours`. The submit button keeps the primary fill with a gold diagonal arrow on a dark chip (`submitStyle="arrow-chip"`).
- **Lokacija i okruženje:** rendered only when `location.distanceToCenterM` or `location.nearby` (school / supermarket / service with distance in metres) exist; otherwise omitted. No addresses are shown and no property map exists yet.

## About page (December 2026)
- **Agency introduction:** existing two-column layout, serif headings and numbered 01–03 items are unchanged. Body copy uses line-height 1.7; the "Pogledajte prodaju / izdavanje" links transition to `--color-accent-strong` and nudge their arrow 4px on hover (no motion change under reduced motion beyond colour).
- **Team cards (`TeamGrid`):** a clean 4:5 chest-up portrait, half the card width and centred, with 8px corners, no overlay, gradient, text or badge on the photograph. Portraits are on white; head scale and position are equalised per member via `photo.framing` (`scale`, `x`, `y`) in `src/config/agency.ts` — images are cropped by scale/position only, never stretched. Below the photograph, a `--color-surface` block: name (serif), role (accent), biography excerpt (first paragraph, 4 lines), a statistics row and "Biografija →".
- **Statistics row:** age and years of experience, computed/read from the team data. Large serif numerals, small uppercase labels in `--color-muted-foreground`, a `--color-border` hairline above the row and a single vertical hairline between the two statistics. No shadows or additional borders.
- **Behaviour:** the whole card links to `/tim/[slug]` (stretched link on the name, visible focus ring on the card). Two columns from 1024px inside a centred grid 60% of the container width, stacked full-width below; equal card heights with the stats/action row aligned to the bottom. Hover scales the photograph 1.03 and moves the arrow (hover-capable devices only; disabled for reduced motion).
- **Data note:** both team members are named "Ivan Aleksić"; they differ in slug, role, birth date, experience, biography and photograph and are treated as two distinct people.
