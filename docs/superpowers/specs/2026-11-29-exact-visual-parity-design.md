# Exact Visual Parity Design

## Intent

The React + Express rewrite must look exactly like the existing Next.js reference app, not merely use the same colour tokens. The reference app is the visual source of truth. Functional parity in `diu-sec-api` and `diu-sec-web` stays intact; this work changes presentation plus the read-only data needed to render the same screens.

Why: the human partner explicitly rejected the current “same tokens, simplified markup” result and requires exact visual parity before cutover.

## Goals

- Match the reference app’s shell, layout, spacing, typography, component markup and responsive behavior on every public and admin screen.
- Use the exact Bebas Neue, Source Sans 3 and Geist Mono font files the reference app renders.
- Render the same seeded data in both apps so screenshots are comparable.
- Keep React Router, the Express API, contracts, RBAC, audit rules and all mutation behavior unchanged.
- Prove parity with automated visual checks at mobile and desktop widths, with reduced motion enabled.

## Non-goals

- No redesign, no new visual direction, no new features.
- No changes to validators, mutations, database schema or deployment topology.
- Read-only API/DTO additions are allowed when the SPA currently lacks data the reference UI renders; they must not add mutation paths or weaken RBAC.
- No new major dependency except `recharts`, which is required to reproduce the A-01 chart exactly; record that exception in `DECISIONS.md`. Font files are local assets; Tailwind and Playwright are already installed.
- No attempt to make the frameworks produce identical HTML bytes. The target is identical rendered UI.
- The SPA-only `/health` diagnostic route is excluded from parity baselines.

## Constraints

- Follow repository rules in `README.md`, `AGENTS.md` and `DECISIONS.md`.
- `diu-sec-web` must keep its feature-first layout under `src/features/*` and shared shell under `src/shared/shell/*`.
- Frontend must not import Prisma or backend runtime code. API responses stay typed through `@diu-sec/contracts`.
- Every mutation keeps authenticate → authorize → Zod validate → write → audit.
- Mobile-first at 360px, keyboard accessible, WCAG AA contrast, visible focus rings, reduced-motion support and 400% reflow.
- Preserve reference semantics: native dialog focus containment and Escape dismissal, visible focus indicators, ≥24×24px targets, labelled icon-only controls, text alternatives, and no colour-only status.
- The current `src/styles/globals.css` is already almost a copy of the reference CSS; preserve its rules and add only the missing font-face declarations or corrections needed for identical rendering.
- The reference public header has no `AuthButtons`; the SPA public header must match it. Admin sign-in must remain reachable from the admin shell.

## Approaches considered

1. **Exact visual port (chosen).** Port the reference shell, shared components and page markup/Tailwind classes into the SPA, adapt `next/link` → `react-router-dom` links and server queries → API hooks/DTOs, and add only the missing read-only endpoints/DTO fields. Self-host the exact font files. This is the only approach that satisfies the stated requirement.
2. **Token alignment only.** Define the missing CSS font variables and keep the simplified SPA pages. Rejected: home, shell and other pages would still differ structurally.
3. **Serve reference HTML statically.** Rejected: loses dynamic forms, authentication and RBAC, and defeats the rewrite.

## How it gets built

### 1. Fonts and shared CSS

- Copy these exact generated WOFF2 files from the reference build into `diu-sec-web/public/fonts/`:
  - `.next/static/media/707978d2a38e183d-s.p.1w_qz2ahumqmz.woff2` → `bebas-neue-400-latin.woff2`
  - `.next/static/media/6873f4f49904bdbd-s.p.2adce56gso3ku.woff2` → `source-sans-3-latin.woff2`
  - `.next/static/media/07a39a8a4660cc7c-s.p.0r6juujl39pe6.woff2` → `geist-mono-latin.woff2`
- Declare `@font-face` rules in `src/styles/globals.css` with `font-display: swap`, weights `400`, `200 900` and `100 900`, latin `unicode-range`, and generated fallback metrics (`size-adjust`, `ascent-override`, `descent-override`, `line-gap-override`) from the reference build.
- Resolve `--font-bebas`, `--font-source-sans` and `--font-geist-mono` to `"Family", "Family Fallback"` so computed styles match the reference.
- Keep the existing blue/brutalist utility rules; do not restyle them.

### 2. Read-only data parity

- Add `GET /api/home/highlights` to return the same next-event, featured-project and wing-highlight data the reference `getHomeHighlights()` renders.
- Add `GET /api/members/public/:memberId` returning `MemberPublicDto` with `email`, `batch` and `wingName` so `/join/:memberId` can render the reference card page.
- Extend `EventDto` with `wingName` so the SPA can render the reference wing pill without a second request.
- Extend `VerifyDto` with `revokedAt` and `revokeReason` so certificate detail markup matches.
- Change the SPA member CSV export URL from `/api/admin/members/export.csv` to the reference `/api/admin/members/export`.
- Make the A-01 dashboard subtitle role-aware, matching the reference instead of the hardcoded `Club-wide activity at a glance.`
- Mirror the reference demo seed records in `diu-sec-api/prisma/seed.ts`, including `ExecSession`, committee, magazine, projects, Hall of Fame, notices, resources, sponsors, gallery, FAQ and byte-identical placeholder SVGs. Keep demo data opt-in.

### 3. Shell parity

- Port the public shell from `diu-sec` (`src/frontend/shared/shell/*`) into `diu-sec-web/src/shared/shell/PublicShell.tsx`: full-width pattern wrapper, 1440px cap and shared gutters, sticky header, left-edge Lucide `Menu`, native dialog drawer with all 14 links, 82×40 logo, `Join Now`, minimal footer and skip link. Remove `AuthButtons` from the public header.
- Port the admin shell into `AdminShell.tsx`: logo header/sidebar, brutalist surfaces, dense mono labels and existing navigation structure, while retaining the admin sign-in affordance.
- Port the reference route transition behavior with a CSS page-fade keyed on React Router location; reduced motion disables it.

### 4. Shared components

- Add local SPA equivalents of `PageHero`, `SectionTitle`, `StatNumber` and the small card/badge primitives used by reference page bodies in `diu-sec-web/src/shared/ui/`, using plain elements with the exact reference Tailwind classes. Do not add `@base-ui/react` or `cn`.
- Use the installed `lucide-react` icons already used by the reference for arrows, pins, external links and status markers.

### 5. Page parity

For each reference page body under `diu-sec/src/frontend/features/<domain>/*-page.tsx`, port its markup and Tailwind classes into the matching `diu-sec-web/src/features/<domain>/*Page.tsx`. Replace only:

- `next/link` with `react-router-dom` `Link`;
- server-action/form plumbing with the SPA’s existing API hooks and handlers;
- server-side query props with the existing DTO-backed data loaders;
- client-only reference components with their SPA equivalents;
- `getHomeHighlights()` and public member detail with the read-only endpoints from §2.

Add the missing `/join/:memberId` and `/admin/events/:id` routes. Port order: home first, then the remaining public entry and detail routes, then the 17 admin page routes. No module is considered done until its visual check passes.

### 6. Visual verification

- Run the reference app and the SPA against the same seeded database and uploads.
- Pin web `@playwright/test` to `1.65.1` exactly and use that Chromium for both baseline capture and comparison.
- Configure a visual project matrix at 360×740 and 1440×900, light scheme, reduced motion, `fullPage: true`, `animations: "disabled"`, `caret: "hide"`, `scale: "css"`, `threshold: 0`, `maxDiffPixelRatio: 0`.
- Freeze the browser clock at `2026-11-29T00:00:00Z` for both apps so seed dates render identically.
- Capture baselines with `--update-snapshots` against the reference app on `:3003`, then assert the SPA on `:5173` against the stored baselines.
- Create an Auth.js session cookie for reference admin baselines and a separate SPA-valid `diu_sec_session` for SPA admin assertions; cookies are not interchangeable.
- Keep behavioral e2e and unit tests green; visual checks supplement, never replace, RBAC/audit/Zod tests.

## Verification

- `diu-sec-web`: `pnpm test && pnpm lint && pnpm typecheck && pnpm build && pnpm e2e` with `AUTH_SECRET` sourced silently from `../diu-sec-api/.env`.
- Visual suite passes for all public and admin entry/detail routes at 360px and desktop.
- Computed font families in the SPA match the reference app.
- API seed parity and read-only endpoint tests pass; no existing API or contract test regresses.

## Decisions resolved during builder and gap audits

- **Passing threshold:** zero pixel diff with `threshold: 0` and `maxDiffPixelRatio: 0`; animations disabled. Both the reference baselines and SPA comparisons run through one pinned Playwright/Chromium version from `diu-sec-web`, avoiding cross-version rendering drift.
- **Baseline matrix:** 360×740 and 1440×900, light scheme. Dark mode is covered by the copied token CSS, not a separate screenshot matrix, because neither app exposes a default dark theme toggle.
- **Admin scope:** all 17 admin page routes under the seeded `SUPER_ADMIN` session: `/admin`, `/admin/members`, `/admin/committee`, `/admin/wings`, `/admin/events`, `/admin/events/:id`, `/admin/events/:id/checkin`, `/admin/certificates`, `/admin/magazine`, `/admin/projects`, `/admin/hall-of-fame`, `/admin/notices`, `/admin/resources`, `/admin/sponsors`, `/admin/gallery`, `/admin/access`, `/admin/audit`. Role-specific gating and SPA-only sign-in/denied states stay covered by behavioral tests and are excluded from zero-diff baselines because the reference has no matching markup.
- **State scope:** settled default states plus the overlays that have bespoke visual markup — public nav drawer, gallery lightbox, event syllabus modal and membership card preview. Loading, transient error and not-found states stay covered by structural/e2e tests rather than pixel baselines.
- **Dependencies:** add `recharts` to `diu-sec-web` so A-01 matches the reference chart. Pin `@playwright/test` to `1.65.1`. Do not add `@base-ui/react` or `cn`; plain elements with the reference Tailwind classes are sufficient for the rest.
- **Screenshots:** full-page captures everywhere, with seeded data and volatile date/count regions frozen through seed parity and a fixed browser clock.
- **Fonts:** copy the three generated latin WOFF2 files plus fallback metrics from the reference `.next` build into the SPA; do not fetch from the network at runtime.
- **Public auth:** the SPA public header drops `AuthButtons` to match the reference; admin sign-in stays available in the admin shell.
- **Detail baselines:** `/wings/:slug`, `/events/:slug`, `/magazine/:issueId`, `/verify/:certId` and `/join/:memberId` get separate baselines. SPA `/health` is excluded.
- **Data parity:** read-only API/DTO additions and mirrored demo seed data are in scope because home highlights, public card detail, event wing name and certificate revoke metadata have no current SPA equivalent.

## Impact surface

- **Code:** public/admin shells, all page bodies, shared UI primitives, SPA router, API read-only query routes and DTOs, API demo seed, web CSS/font assets, Playwright config and visual specs.
- **Data:** no schema or migration changes; demo seed rows and placeholder SVG bytes must match the reference; no production writes.
- **Interfaces:** read-only HTTP DTOs gain fields and two new GET routes; no validator or mutation contracts change.
- **Tests:** existing unit/e2e suites stay green; new API tests cover read-only additions; new Playwright visual suite covers the route matrix with zero-diff assertions.
- **Documentation:** `DECISIONS.md`, this spec, the implementation plan, web deployment notes and cutover plan must reflect the added routes/dependencies and remaining cutover dependency on exact parity.
- **Release:** cutover stays blocked until the visual suite passes; rollback is the existing Next.js deployment because no data is migrated or mutated by this work.

No open choices remain; the plan owns the remaining file-level details.
