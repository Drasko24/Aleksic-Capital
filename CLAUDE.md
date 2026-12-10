# Aleksic Capital — Project Instructions

## Mission and scope
Build a distinctive, responsive real estate agency website for apartment sales and rentals in Montenegro. Prioritize frontend quality, property discovery and maintainability. The public site uses demonstration data until real listings are entered. The backend (PostgreSQL, authentication, admin panel) is approved and follows `docs/plans/backend-admin.md`; DEV only. Deployment and production infrastructure remain deferred until explicitly requested. Maintain secure development practices throughout.

## Source of truth
- Read `docs/design-system.md` before creating or modifying UI.
- Inspect `references/` and `assets/client/` when available. References inform design principles, not pixel-for-pixel copying.
- Client Instagram: https://www.instagram.com/aleksic_capital.me/ — do not derive the palette blindly from promotional imagery.
- Reference: https://novaluxinvest.me/ — retain useful property browsing patterns, not its generic visual styling.
- Explicit user instructions override these defaults. Do not silently change approved design decisions or expand scope. Record material assumptions and report inaccessible references.

## Working method
1. Inspect the repository, existing stack, assets and relevant instructions before editing.
2. Plan the requested work briefly, then implement unless approval is explicitly required or a blocking decision is missing.
3. Reuse existing components and semantic design tokens. Keep documentation and implementation synchronized.
4. Run applicable build, lint, type-check and tests. Inspect actual rendered pages in a browser and refine visual defects before reporting completion.
5. Report changes, checks actually performed, limitations, assumptions and remaining work. Never claim unperformed tests or production readiness.

## Architecture
- Preserve the existing stack if suitable. For an empty repository, select a maintainable TypeScript architecture with SEO-friendly public property pages; explain the choice.
- Separate UI, typed property models, data access and agency configuration. Use a replaceable local fixture repository initially.
- Reuse PropertyCard, gallery, filter controls, header and footer. Avoid monolithic pages, unnecessary dependencies and speculative abstractions.
- Public scope: homepage, sales/rental catalog, property details, About, Contact and saved properties. Sales and rentals share the catalog implementation.
- Preserve filters and sorting in URL parameters. Saved properties may use localStorage. All visible controls must work; never simulate successful inquiry delivery.
- Use Montenegrin Latin script and Ijekavian spelling. Prepare for localization without displaying a nonfunctional language switch.
- Use semantic HTML, accessible dialogs, visible focus, meaningful metadata and responsive images.

## Visual quality is a requirement
Follow the Contemporary Architectural Editorial direction in `docs/design-system.md`. Do not use generic AI-generated UI patterns or uncustomized component-library styling. Do not confuse premium design with excessive whitespace, oversized headings or decoration.

## Assets and content
- No authentic property photography has been supplied yet. Use appropriately licensed stock photographs or neutral placeholders for development. Prefer complete photographic compositions where sourcing is feasible.
- Independently source and download images if network access and permissions allow. Verify source and license, store local optimized assets, and document provenance in `docs/image-sources.md` (source URL, author, license, filename, usage).
- Never scrape competitor listings or assume Instagram images are licensed. Never represent stock or AI-generated imagery as actual agency inventory, staff or offices.
- Clearly label demonstration listings; do not invent real prices, addresses, contact details, statistics, testimonials or availability. Omit unknown facts.
- Keep image references and business information centralized and replaceable. Preserve the real logo when supplied; otherwise use a temporary text wordmark.

## Verification before completion
- Inspect rendered screenshots at 390, 768, 1024, 1440 and 1920px; check usability at 320px.
- Review composition, spacing, typography, contrast, cropping, overflow, mobile navigation and visual consistency. Perform at least one refinement pass for substantial UI work.
- Verify navigation, filters, sorting, gallery, saved properties and empty states when affected.
- Respect reduced motion and keyboard navigation. Do not claim visual verification if browser tooling is unavailable.

## Boundaries
Do not deploy, push commits, commit, modify production infrastructure, introduce paid services or access a production server or database without explicit authorization. Backend work is limited to what `docs/plans/backend-admin.md` approves, phase by phase. Do not expose secrets. Do not overwrite unrelated user changes. Do not bypass permissions or licensing restrictions to obtain assets.

## Backend, auth and admin (`docs/plans/backend-admin.md`)
- Authorization is deny-by-default and always checked server-side in every protected page, Server Action and Route Handler. `proxy.ts` is a UX redirect only, never the authorization layer.
- Schema changes: edit the schema, `drizzle-kit generate`, review the SQL, then `migrate`. An applied migration is never edited; a new migration is the fix. `drizzle-kit push` only on a disposable local database.
- Never read real `.env` files or print secrets. Document variables in `.env.example` (names and fake values only).
- Git: backend implementation happens only on the `backend` branch (created from `dev`); `dev` stays untouched until a merge is approved. One commit per completed and verified step. No push, merge or deploy without explicit approval. No unrelated refactoring.
- Every implementation phase ships with its tests and acceptance criteria; do not report a test as passed unless it was run.
