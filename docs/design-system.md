# Aleksic Capital — Design System

Status: proposed v1, pending client assets and visual validation. This document defines the initial visual direction, not a claim of approved client branding.

## 1. Creative direction
**Contemporary Architectural Editorial** — architectural precision, warmth, restrained sophistication and efficient property discovery. The site should work equally well for affordable rentals and high-value sales. Photography and typography lead; decoration is secondary.

Reference principles: The Modern House, Fantastic Frank and Kinfolk. From the supplied Nova Lux Invest references, retain property information hierarchy, galleries and contact access. From Prego, retain stronger architectural composition. From the location references, retain tall photographic navigation and image-lightening hover. Avoid oversized floating search cards, intrusive widgets and blurred white overlays.

## 2. Color tokens
Architectural Sand is the initial palette. Use semantic CSS variables or equivalent centralized tokens.

| Token | Value | Usage |
|---|---|---|
| background | #F4F1EB | Main canvas, limestone |
| surface-secondary | #E5DFD5 | Sandstone section backgrounds |
| surface | #FFFFFF | Functional surfaces when needed |
| foreground | #252824 | Graphite text, primary buttons, dark sections |
| muted-foreground | #696963 | Supporting text |
| accent | #956044 | Copper emphasis, selected states, links where appropriate |
| border | #D0C9BE | Subtle decorative separators |
| control-border | #89867E | Visible input boundaries where required |
| on-dark | #F4F1EB | Text on graphite |
| on-accent | #FFFFFF | Text on copper |

Use roughly 60% main canvas, 20% secondary surfaces, 15% graphite and 5% copper, excluding photography; this is a guide, not a quota. Use graphite for primary actions. Copper is not a universal decoration. Define hover, focus, disabled and semantic feedback tokens centrally; verify WCAG AA contrast (4.5:1 normal text, 3:1 large text and relevant non-text UI). Decorative borders are not automatically suitable for input boundaries. Do not use muted text on dark surfaces without checking contrast. No generic emerald, black-and-gold styling or decorative gradients. Functional image scrims are allowed for legibility.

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
Labels remain visible; placeholders are examples, not labels. Use near-square fields, consistent heights (approximately 44–48px), readable text and clear error messages. Homepage search is a compact integrated strip: transaction, location, apartment structure, budget, search. Advanced filters belong in the catalog. Mobile filters use a labeled accessible drawer or sheet. Preserve filter state in URL. Show result count, reset and useful empty states.

### Header
Approximately 72–88px desktop. Logo/wordmark left, navigation and clear contact action. Navigation: Naslovna, Prodaja, Izdavanje, O nama, Kontakt; discreet saved-properties access. Mobile menu must be accessible and usable. No unnecessary top bar, floating social buttons or inactive language switch.

### Hero
Asymmetric split: approximately 40–45% text and 55–60% architectural image. Strong serif headline, short copy and one primary action. Draft headline: “Prostor za vaše buduće planove.” Use authentic residential architecture in daylight, natural materials and neutral tones. Avoid full-viewport height and giant floating forms. At mobile widths, intentionally recompose image, heading and search rather than retaining desktop heights.

### PropertyCard
Image-led, no heavy outer container or shadow. Consistent 4:3 image ratio as starting point. Location, meaningful title, area, bedrooms and price; transaction type when needed. Example title: “Dvosoban stan u Central Pointu”. No comma-separated data dump. Use local currency formatting (e.g. 185.000 €, 650 €/mj.) and m². Use a semantic primary link with a separate save button; do not nest interactive elements. Only show status labels supported by data. Three columns desktop, two where tablet width permits, one small mobile. No autoplay or repeated contact buttons on every card.

### Location panels
Four tall photographic panels (approximately 2:3) on desktop when supported by data. Name, actual result count if available and directional arrow over lower image area. Entire panel is a link to filtered catalog. Initial subtle darkening; hover/focus restores natural brightness, image scale 1 to 1.035, slight text/arrow movement, 350–500ms transition. Keep text legible in every state. Mobile: adapt to a two-column or single-column layout according to legibility; no hover-dependent content. No blur or white overlay cards.

### Property gallery and detail
Show title, location and price before the gallery. Desktop: large main image plus supporting images; mobile: swipe gallery. Provide photo count, view-all, keyboard navigation, accessible fullscreen dialog and focus restoration. Do not darken property photos decoratively. Essential characteristics in a compact grid with separators; amenities in a clean list, not colored pills. Description and contact panel form a two-column desktop layout; contact panel may be sticky within its parent. Mobile contact bar may appear on detail pages only, without covering content. Related properties reuse PropertyCard.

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

**Tokens** live in `src/styles/globals.css` as CSS custom properties. Added, contrast-checked derivatives (WCAG AA):

| Token | Value | Purpose | Contrast |
|---|---|---|---|
| muted-on-secondary | #5E5E58 | Supporting text on sandstone (muted-foreground is only 4.17:1 there) | 4.92:1 on #E5DFD5 |
| accent-strong | #7D4F37 | Copper text/eyebrows, especially on sandstone (accent is 3.93:1 there) | 6.12:1 on #F4F1EB |
| muted-on-dark | #B8B3A8 | Supporting text on graphite | 7.14:1 |
| accent-on-dark / focus-ring-on-dark | #C9A27F / #E2C3A5 | Copper and focus on graphite | 6.36:1 |
| error / success | #9B2C1F / #3F6B4B | Form feedback | 6.72:1 / 5.45:1 |
| primary-hover / active, secondary-hover, disabled-bg/fg, notice-bg | see CSS | Interaction states | — |

Base pairs verified: foreground/background 13.23:1; muted-foreground/background 4.90:1; accent/background 4.62:1; on-accent/accent 5.21:1; control-border/background 3.23:1 (non-text ≥ 3:1).

**Typography**: Instrument Serif (400, normal + italic) and Manrope (400–700) are self-hosted at build time via `next/font` (SIL Open Font License) with `latin` + `latin-ext` subsets and `font-display: swap`. Rendered output was checked for č ć š ž đ and uppercase forms (Č, Š, Ž) in headings and UI; no fallback font was needed. Display serif is used for h1/h2, location names and the wordmark only; card titles, prices and all controls use Manrope.

**Documented exceptions**
- Small dark labels on photographs ("Ilustrativna fotografija", gallery counter) use a 66–72% graphite fill for legibility — functional, not decorative.
- Location panels use the functional bottom scrim (`--scrim-bottom`) plus brightness(0.8) at rest; hover/focus restores brightness(1).
- "Demo oglas" and status ("Rezervisano") card labels are data-driven and are the only badges used.
- Hero/editorial imagery is stock and labelled "Ilustrativna fotografija" until authentic photography is supplied.

**Breakpoints**: 640 (2-col cards), 768 (tablet facts/footer), 900 (gallery mosaic), 1024 (desktop header, split hero, 3-col cards, sticky contact panel), 1100 (single-row key facts).
