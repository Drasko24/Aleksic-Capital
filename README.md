# Aleksić Capital — website

Responsive real-estate website for apartment sales and rentals in Montenegro (Montenegrin, Latin script).
Current phase: **frontend with demonstration data**. No database, admin, authentication or deployment.

## Stack
Next.js 16 (App Router, TypeScript, React 19), CSS Modules + design tokens, `next/font`, `next/image`.
Chosen for SEO-friendly server-rendered property pages, static generation of listing pages, and a
small dependency footprint (no UI library). Tests: Vitest (unit) and Playwright (functional).

## Commands
```bash
npm install
npm run dev            # http://localhost:3000
npm run build && npm start
npm run lint
npm run typecheck
npm test               # unit tests
npm run build && npm run test:e2e   # functional tests (starts `next start` on :3100)
node scripts/screenshots.mjs http://localhost:3100 screenshots   # visual QA screenshots
```

## Structure
```
src/app/                 routes: /, /prodaja, /izdavanje, /nekretnine/[slug], /o-nama, /kontakt, /sacuvano
src/components/          layout, property (card, gallery, facts…), catalog (filters), home, contact, about, ui
src/config/agency.ts     agency identity, contact, social, owners  ← replace with client data
src/content/about.ts     About/home intro copy (temporary)
src/data/                fixtures (demo listings), listings (real listings), locations, image registry, repository
src/lib/                 typed property model, filter/sort logic, formatting, inquiry, saved-properties store
src/i18n/                UI dictionary (Montenegrin)
src/styles/globals.css   design tokens
docs/                    design system, image sources, session handover
```
See `docs/session-handover.md` for status and next steps.
