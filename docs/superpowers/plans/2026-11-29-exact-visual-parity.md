# Exact Visual Parity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `diu-sec-web` render pixel-identical public and admin screens to the Next.js `diu-sec` reference, using only read-only API additions and the exact fonts, markup, classes and seeded content the reference uses.

**Architecture:** Keep the React Router SPA and Express API. Port reference presentation into `diu-sec-web/src/shared` and `src/features`, replace server reads with typed API reads, and add only the missing read-only endpoints/DTO fields in `diu-sec-api`. A single pinned Playwright harness captures reference baselines on `:3003` and compares the SPA on `:5173` with zero pixel diff.

**Tech Stack:** React 19, React Router 7, Vite 8, Tailwind 4, Express 5, Prisma 6, Zod 3, TypeScript strict, Vitest, Playwright 1.65.1, Recharts 3.

**Spec:** `docs/superpowers/specs/2026-11-29-exact-visual-parity-design.md`

## Global Constraints

- The reference app is the visual source of truth; no redesign, no new features.
- Do not change validators, mutations, database schema, RBAC, audit rules or deployment topology.
- Read-only API/DTO additions are allowed; no mutation path may be added or weakened.
- Frontend must not import Prisma or backend runtime code; API responses stay typed through `@diu-sec/contracts`.
- Every mutation keeps authenticate → authorize → Zod validate → write → audit.
- Mobile-first at 360px, keyboard accessible, WCAG AA, visible focus rings, reduced-motion support and 400% reflow.
- Preserve native dialog focus containment, Escape dismissal, labelled icon-only controls, text alternatives and non-colour-only status.
- Keep `@playwright/test` pinned exactly to `1.65.1`; use its Chromium for both baseline capture and comparison.
- Visual target: `fullPage: true`, `animations: "disabled"`, `caret: "hide"`, `scale: "css"`, `threshold: 0`, `maxDiffPixelRatio: 0`.
- Baseline matrix: 360×740 and 1440×900, light scheme, browser clock fixed at `2026-11-29T00:00:00Z`.
- No production cutover until the full visual suite passes; rollback is the existing Next.js deployment.

## Review Focus

- **Undefined or substitute fonts:** a task pins the exact WOFF2 bytes, font-face metrics and computed family names; `tests/fonts.test.ts` checks asset bytes and CSS declarations, and the home visual baseline catches computed rendering drift.
- **Seed/date drift between apps:** the seed task mirrors every demo record and placeholder asset; `tests/seed.test.ts` asserts representative rows and the visual suite freezes the clock and resolves detail URLs from seeded slugs.
- **Auth cookies are not interchangeable:** the visual harness task creates a reference Auth.js cookie and a separate `diu_sec_session`; `tests/visual-harness.test.ts` asserts both cookie paths and admin baselines prove each app accepts only its own.
- **Bespoke overlay states are easy to omit:** the shell and public-page tasks add drawer, syllabus-modal, lightbox and card-preview visual baselines; those tests open each overlay before capture.
- **Missing read-only data silently changes markup:** the API tasks add home highlights, public card detail, event wing name, certificate revoke metadata and the CSV export alias; API contract tests pin every new field and `tests/export-url.test.ts` pins the SPA URL.

Files are named relative to the repository that owns them: `diu-sec` (reference/docs), `diu-sec-api`, or `diu-sec-web`. Commit in the owning repository after each task with `feat(visual-parity-N): <summary>`.

---

### Task 1: Visual gate and dependency pins

**Files:**
- Modify: `diu-sec-web/package.json`, `diu-sec-web/playwright.config.ts`
- Create: `diu-sec-web/e2e/visual-routes.ts`, `diu-sec-web/e2e/visual-cookies.ts`, `diu-sec-web/e2e/visual.spec.ts`, `diu-sec-web/tests/visual-harness.test.ts`
- Create: `diu-sec/e2e/print-admin-cookie.mjs`
- Modify: `diu-sec/docs/DECISIONS.md`
- Baseline directory: `diu-sec-web/e2e/visual.spec.ts-snapshots/`

**Interfaces:**
- Produces: `visualRoutes` with `{ name, path, admin?, prepare? }[]`; `spaAdminCookie(): string`; `referenceAdminCookie(): string` reading `REFERENCE_ADMIN_COOKIE`; `apiUrl(): string` reading `VITE_API_URL` or `http://localhost:4000`.
- Consumes: existing `signSessionCookie` in `diu-sec-web/e2e/helpers.ts` and `superAdminCookie` logic in `diu-sec/e2e/helpers.ts`.

- [ ] **Step 1: Write the failing harness test**

`tests/visual-harness.test.ts` must assert: `package.json` has `"@playwright/test": "1.65.1"` and `"recharts": "^3.11.1"`; `playwright.config.ts` defines `chromium` and `visual` projects; `visual-routes.ts` contains the 14 public entry paths, 5 public detail paths and all 17 admin paths from the spec; `visual.spec.ts` uses `clock.setFixedTime`, `reducedMotion: "reduce"`, `fullPage: true`, `animations: "disabled"`, `caret: "hide"`, `scale: "css"`, `threshold: 0`, `maxDiffPixelRatio: 0`; both cookie helpers exist.

- [ ] **Step 2: Run it and confirm failure**

Run in `diu-sec-web`: `pnpm test -- tests/visual-harness.test.ts`. Expected: FAIL because the files do not exist.

- [ ] **Step 3: Implement the harness**

Pin `@playwright/test` to `1.65.1`, add `recharts@^3.11.1`, and split `playwright.config.ts` into a `chromium` project matching every spec except `visual.spec.ts` and a `visual` project matching only `visual.spec.ts`, using the web base URL `http://localhost:5173`; let `VISUAL_BASE_URL` override it for baseline capture. Use `page.context().addCookies([{ name, value, url: baseURL }])`; reference admin routes read `REFERENCE_ADMIN_COOKIE`, SPA admin routes use `spaAdminCookie()` with the seeded super-admin email from `ADMIN_EMAIL` or `admin@diu.edu.bd`. Resolve detail IDs from public API responses at runtime.

- [ ] **Step 4: Run the harness test**

Run: `pnpm test -- tests/visual-harness.test.ts`. Expected: PASS.

- [ ] **Step 5: Capture reference baselines**

Start `diu-sec` on `:3003` and `diu-sec-api` on `:4000`. From `diu-sec`, run `REFERENCE_ADMIN_COOKIE="$(node e2e/print-admin-cookie.mjs)"` (the script reads `AUTH_SECRET`/`.env` and the seeded super admin). Then from `diu-sec-web` run `VISUAL_BASE_URL=http://localhost:3003 pnpm e2e --project=visual --update-snapshots`. Expected: all reference baselines written; SPA-only `/health` is absent.

- [ ] **Step 6: Confirm the SPA currently fails the gate**

Run: `pnpm e2e --project=visual`. Expected: FAIL against the stub SPA; this establishes the gate.

- [ ] **Step 7: Log and commit**

Append decisions for the pinned Playwright version, `recharts` exception and baseline matrix to `diu-sec/docs/DECISIONS.md`. Commit the harness in `diu-sec-web` and the cookie helper/docs in `diu-sec`.

### Task 2: Exact fonts and CSS variables

**Files:**
- Create: `diu-sec-web/public/fonts/bebas-neue-400-latin.woff2`, `source-sans-3-latin.woff2`, `geist-mono-latin.woff2`
- Modify: `diu-sec-web/src/styles/globals.css`
- Create: `diu-sec-web/tests/fonts.test.ts`

**Interfaces:**
- Consumes: exact generated files in `diu-sec/.next/static/media/` and font CSS in `diu-sec/.next/static/chunks/02ljs1hfsfei7.css`.
- Produces: `--font-bebas: "Bebas Neue", "Bebas Neue Fallback"`, `--font-source-sans: "Source Sans 3", "Source Sans 3 Fallback"`, `--font-geist-mono: "Geist Mono", "Geist Mono Fallback"`.

- [ ] **Step 1: Write the failing font test**

`tests/fonts.test.ts` must compare SHA-256 hashes of the copied files to constants `441b026df205d28954f61b6989c7bbd228c0adff42f746a266c6a5d89134bc34` (Bebas Neue), `587435ca9d90732b8c1ce4958222c6ad3ade2b875500188e1d318efbcb61f4c5` (Source Sans 3), and `5f3d6ad60f29d6cb708414ec6887163d63bf197377ef5417d2483ff31ace6c3b` (Geist Mono), and assert `globals.css` contains all three `@font-face` families with weights `400`, `200 900`, `100 900`, `font-display: swap`, `unicode-range`, and fallback metrics `117.32%/39.11%/76.72%`, `109.21%/42.66%/93.76%`, `74.67%/21.92%/134.59%`.

- [ ] **Step 2: Run it and confirm failure**

Run: `pnpm test -- tests/fonts.test.ts`. Expected: FAIL because assets/declarations are missing.

- [ ] **Step 3: Copy assets and declare faces**

Copy the reference files byte-for-byte, add the three `@font-face` blocks plus three `Fallback` faces, and resolve the three `--font-*` variables in `:root`. Preserve all existing blue/brutalist rules.

- [ ] **Step 4: Run the test and commit**

Run: `pnpm test -- tests/fonts.test.ts`. Expected: PASS. Commit in `diu-sec-web`.

### Task 3: Home highlights read-only API

**Files:**
- Modify: `diu-sec-api/src/packages/contracts/src/dto.ts`
- Create: `diu-sec-api/src/features/home/queries.ts`, `diu-sec-api/src/features/home/router.ts`, `diu-sec-api/tests/home.test.ts`
- Modify: `diu-sec-api/src/app.ts`

**Interfaces:**
- Produces: `GET /api/home/highlights` → `dto.HomeHighlightsDto = { upcoming: HomeEventDto[]; wings: HomeWingDto[]; nextEvent: HomeEventDto | null; nowIso: string }`; `HomeEventDto` mirrors the reference `startsAt >= now` and `endsAt >= now` queries with ISO dates and no featured-project field.

- [ ] **Step 1: Write failing API tests**

`tests/home.test.ts` must assert: three upcoming published events ordered by `startsAt`, wings ordered by name, next event includes ongoing events and excludes events whose `endsAt < now`, and `nowIso` is an ISO string. Add a contract type assertion for `HomeHighlightsDto`.

- [ ] **Step 2: Run them and confirm failure**

Run in `diu-sec-api`: `pnpm test -- tests/home.test.ts`. Expected: FAIL because the route does not exist.

- [ ] **Step 3: Implement the query and router**

Port the Prisma filters and selects from `diu-sec/src/backend/features/home/queries.ts` without Next cache calls; mount `homeRouter` at `/api/home`. No auth and no audit: this is a public read.

- [ ] **Step 4: Run tests and commit**

Run: `pnpm test -- tests/home.test.ts && pnpm typecheck`. Expected: PASS. Commit in `diu-sec-api`.

### Task 4: Detail DTOs and export alias

**Files:**
- Modify: `diu-sec-api/src/packages/contracts/src/dto.ts`, `diu-sec-api/src/features/members/queries.ts`, `diu-sec-api/src/features/members/router.ts`, `diu-sec-api/src/features/events/queries.ts`, `diu-sec-api/src/features/certificates/queries.ts`, `diu-sec-api/src/app.ts`
- Modify tests: `members-public.test.ts`, `members-admin.test.ts`, `events.test.ts`, `certificates.test.ts`

**Interfaces:**
- Produces: `MemberCardDto extends MemberPublicDto { email, batch, wingName }`; `GET /api/members/public/:memberId`; `EventDto.wingName: string | null`; `VerifyDto.certificate.revokedAt/revokeReason`; `GET /api/admin/members/export` aliasing the existing audited CSV handler. `MemberPublicDto` stays free of contact data.

- [ ] **Step 1: Write failing tests**

Add assertions for the new DTO fields, the public card endpoint, the CSV alias and every `toEventDto` caller returning `wingName` including `null`.

- [ ] **Step 2: Run them and confirm failure**

Run: `pnpm test -- tests/members-public.test.ts tests/members-admin.test.ts tests/events.test.ts tests/certificates.test.ts`. Expected: FAIL on missing route/fields.

- [ ] **Step 3: Implement the projections**

Include `wing: { select: { name: true } }` in every event query that reaches `toEventDto`; include the member's wing and contact fields in the public card query; include revoke metadata in `toVerifyDto`; register the `/export` alias to the same handler used by `/export.csv`. Do not add a mutation or change validators.

- [ ] **Step 4: Run tests and commit**

Run: `pnpm test && pnpm typecheck`. Expected: PASS. Commit in `diu-sec-api`.

### Task 5: Demo seed parity

**Files:**
- Modify: `diu-sec-api/prisma/seed.ts`
- Modify: `diu-sec-api/tests/seed.test.ts`

**Interfaces:**
- Consumes: `diu-sec/prisma/seed.ts` and its generated placeholder assets.
- Produces: same demo-visible records for `ExecSession`, `CommitteeMember`, `MagazineIssue`, `Article`, `Project`, `HallOfFameEntry`, `Notice`, `Resource`, `Sponsor`, `GalleryAlbum`, `GalleryPhoto` and `Faq`, with seed opt-in unchanged.

- [ ] **Step 1: Write failing seed assertions**

`tests/seed.test.ts` must assert representative titles/labels/slugs and dates for every listed model, plus byte-identical SVG placeholder output for sponsor logos, gallery covers and photos.

- [ ] **Step 2: Run them and confirm failure**

Run: `pnpm test -- tests/seed.test.ts`. Expected: FAIL for the missing records.

- [ ] **Step 3: Mirror the reference seed**

Copy values from the reference file, keep `BOOTSTRAP_ONLY=true`/default non-destructive behavior and `SEED_DEMO=true` opt-in, and generate the same local SVG bytes. Do not touch schema or migrations.

- [ ] **Step 4: Run the full API suite and commit**

Run: `pnpm test && pnpm typecheck`. Expected: PASS. Commit in `diu-sec-api`.

### Task 6: Shared UI primitives and route transition

**Files:**
- Create: `diu-sec-web/src/shared/ui/PageHero.tsx`, `SectionTitle.tsx`, `StatNumber.tsx`, `diu-sec-web/src/shared/shell/RouteTransition.tsx`
- Create: `diu-sec-web/tests/shared-ui.test.ts`
- Modify: `diu-sec-web/src/app/router.tsx`

**Interfaces:**
- Produces: `PageHero({ eyebrow, title, description?, children? })`, `SectionTitle({ children, id? })`, `StatNumber({ value })`, `RouteTransition({ children })`. All classes match the reference exactly.
- Consumes: exact reference markup from `diu-sec/src/frontend/shared/page-hero.tsx` and `stat-number.tsx`.

- [ ] **Step 1: Write failing structural tests**

Assert the four exports, exact class substrings (`hero-surface rise-in`, `section-title`, `sr-only`, `page-fade`) and that reduced motion zeroes view transitions in `globals.css`.

- [ ] **Step 2: Run them and confirm failure**

Run: `pnpm test -- tests/shared-ui.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement primitives**

Use plain elements; do not add `@base-ui/react` or `cn`. Copy `StatNumber`'s reduced-motion guard and `sr-only` final value. Key `RouteTransition` on React Router location using CSS `page-fade`.

- [ ] **Step 4: Run tests and commit**

Run: `pnpm test -- tests/shared-ui.test.ts && pnpm typecheck`. Expected: PASS. Commit in `diu-sec-web`.

### Task 7: Public shell parity

**Files:**
- Create: `diu-sec-web/src/shared/shell/SiteHeader.tsx`, `SiteNavDrawer.tsx`, `SiteFooter.tsx`
- Modify: `diu-sec-web/src/shared/shell/PublicShell.tsx`, `diu-sec-web/tests/shells.test.ts`

**Interfaces:**
- Produces: `SiteHeader`, `SiteNavDrawer`, `SiteFooter`; `PublicShell` composes them and removes `AuthButtons`.
- Consumes: `PUBLIC_NAV_GROUPS` with all 14 routes and the reference classes from `diu-sec/src/frontend/shared/shell/*`.

- [ ] **Step 1: Write failing tests**

`tests/shells.test.ts` must assert: no `AuthButtons` import in `PublicShell`; sticky header; left-edge `aria-label="Menu"` button; native `<dialog>`; 14 links; 82×40 logo; shared `px-6 sm:px-10 lg:px-16` gutters; 1440px cap; minimal footer; skip link.

- [ ] **Step 2: Run them and confirm failure**

Run: `pnpm test -- tests/shells.test.ts`. Expected: FAIL.

- [ ] **Step 3: Port the shell**

Replace `max-w-5xl` with the reference containers, keep React Router `Link`, preserve native dialog focus/Escape/backdrop behavior and add `aria-expanded` state.

- [ ] **Step 4: Verify and commit**

Run: `pnpm test -- tests/shells.test.ts && pnpm e2e --project=visual --grep "drawer|home"`. Expected: tests PASS; home/drawer visual may still fail until later tasks, so record the diff as remaining work. Commit in `diu-sec-web`.

### Task 8: Home page parity

**Files:**
- Modify: `diu-sec-web/src/features/home/HomePage.tsx`
- Create: `diu-sec-web/src/features/home/HeroEventBanner.tsx`, `HomeHighlights.tsx`, `diu-sec-web/tests/home-view.test.ts`

**Interfaces:**
- Consumes: `GET /api/home/highlights` from Task 3 and `StatNumber` from Task 6.
- Produces: `HomePage`, `HeroEventBanner`, `HomeHighlights`.

- [ ] **Step 1: Write failing view tests**

Assert the exact impact values, hero CTAs, `Next event` banner, UTC `en-GB` dates, seat counts, empty states and that `nextEvent.startsAt <= nowIso` renders `Happening now`.

- [ ] **Step 2: Run them and confirm failure**

Run: `pnpm test -- tests/home-view.test.ts`. Expected: FAIL.

- [ ] **Step 3: Port the markup**

Copy the reference `home-page.tsx` JSX and Tailwind classes verbatim, replacing `Suspense` with the SPA loading state and `next/link` with React Router `Link`. Preserve the height-matched fallback and reduced-motion-friendly stagger classes.

- [ ] **Step 4: Verify visual parity**

Run: `pnpm test -- tests/home-view.test.ts && pnpm e2e --project=visual --grep home`. Expected: PASS at both viewports.

- [ ] **Step 5: Commit**

Commit in `diu-sec-web`.

### Task 9: Public committee, wings, membership and verification pages

**Files:**
- Modify: `diu-sec-web/src/features/committee/CommitteePage.tsx`, `wings/WingsPage.tsx`, `wings/WingDetailPage.tsx`, `membership/JoinPage.tsx`, `membership/MembershipForm.tsx`, `membership/MemberIdCard.tsx`, `certificates/VerifyPage.tsx`, `certificates/VerifyDetailPage.tsx`, `src/app/router.tsx`
- Create: `diu-sec-web/src/features/membership/MemberCardPage.tsx`
- Modify tests: `committee-view.test.ts`, `wings-view.test.ts`, `member-card.test.ts`, `certificates-view.test.ts`

**Interfaces:**
- Consumes: `MemberCardDto` and `VerifyDto` from Task 4; existing committee/wings APIs.
- Produces: `/join/:memberId` route and `MemberCardPage`.

- [ ] **Step 1: Write failing tests**

Assert the reference `PageHero` copy, session filter, roster labels, wing responsibilities, join form/card markup, pending/approved/revoked card states, revoke reason text and `/join/:memberId`.

- [ ] **Step 2: Run them and confirm failure**

Run the four named test files. Expected: FAIL.

- [ ] **Step 3: Port page markup**

Copy each reference `*page.tsx` body and classes, replacing only links, data sources and form plumbing. Keep all existing validation, rate limiting, honeypot and API error handling.

- [ ] **Step 4: Verify visual parity**

Run: `pnpm test && pnpm e2e --project=visual --grep "committee|wings|join|verify|card"`. Expected: PASS at both viewports.

- [ ] **Step 5: Commit**

Commit in `diu-sec-web`.

### Task 10: Remaining public pages and overlays

**Files:**
- Modify: all remaining `diu-sec-web/src/features/{events,magazine,hall-of-fame,projects,notices,resources,partners,gallery,faq,contact}/*Page.tsx` and their supporting components.
- Modify tests: `events-view.test.ts`, `magazine-view.test.ts`, `hall-of-fame-view.test.ts`, `projects-view.test.ts`, `notices-view.test.ts`, `resources-view.test.ts`, `partners-view.test.ts`, `gallery-view.test.ts`, `faq-contact-view.test.ts`.

**Interfaces:**
- Consumes: `EventDto.wingName` from Task 4 and existing DTO-backed loaders.
- Produces: exact public page markup for modules 05–14 and 06–08 detail routes.

- [ ] **Step 1: Write failing tests**

Assert reference copy, filters, tabs (`endsAt` semantics), seat counter, syllabus modal, gallery lightbox, article bodies split on blank lines, notice category/pin rules, contact honeypot and all link labels/classes.

- [ ] **Step 2: Run them and confirm failure**

Run the nine named test files. Expected: FAIL.

- [ ] **Step 3: Port page markup**

Copy reference JSX and classes; keep existing API mutations, RBAC-independent public behavior, camera fallback and error/empty states.

- [ ] **Step 4: Verify visual parity including overlays**

Run: `pnpm test && pnpm e2e --project=visual --grep "events|magazine|hall-of-fame|projects|notices|resources|partners|gallery|faq|contact"`. Expected: PASS at both viewports; the syllabus and lightbox baselines open their overlays.

- [ ] **Step 5: Commit**

Commit in `diu-sec-web`.

### Task 11: Admin shell and A-01 dashboard

**Files:**
- Create: `diu-sec-web/src/shared/shell/AdminSidebar.tsx`
- Modify: `diu-sec-web/src/shared/shell/AdminShell.tsx`, `src/features/dashboard/DashboardPage.tsx`, `src/features/dashboard/WingDistributionChart.tsx`, `tests/shells.test.ts`, `tests/dashboard-view.test.ts`

**Interfaces:**
- Consumes: `useSession`, existing `adminNavFor`, `GET /api/admin/dashboard`.
- Produces: `AdminSidebar`, `AdminShell` matching `diu-sec/src/app/admin/layout.tsx`; `WingDistributionChart` using Recharts.

- [ ] **Step 1: Write failing tests**

Assert section labels A-01–A-12, mobile `<details>` menu, 64px desktop sidebar, `admin-banner`, role pill, `View site`, skip link, exact dashboard card labels/counts, role-aware subtitle and Recharts chart.

- [ ] **Step 2: Run them and confirm failure**

Run: `pnpm test -- tests/shells.test.ts tests/dashboard-view.test.ts`. Expected: FAIL.

- [ ] **Step 3: Port shell and chart**

Replace the top-nav layout with the reference flex/sidebar layout; keep `ProtectedRoute` sign-in for unauthenticated users but render no sign-in controls in authenticated baselines. Reproduce the reference Recharts props exactly.

- [ ] **Step 4: Verify visual parity**

Run: `pnpm test -- tests/shells.test.ts tests/dashboard-view.test.ts && pnpm e2e --project=visual --grep "admin"`. Expected: admin dashboard PASS; other admin diffs remain until later tasks.

- [ ] **Step 5: Commit**

Commit in `diu-sec-web`.

### Task 12: Admin A-02 through A-05 pages

**Files:**
- Modify: `diu-sec-web/src/features/members/AdminMembersPage.tsx`, `committee/AdminCommitteePage.tsx`, `wings/AdminWingsPage.tsx`, `events/AdminEventsPage.tsx`, `events/AdminCheckInPage.tsx`
- Create: `diu-sec-web/src/features/events/AdminEventPage.tsx`
- Modify: `src/app/router.tsx`; add `tests/export-url.test.ts`
- Modify tests: existing admin member/committee/wings/events view tests.

**Interfaces:**
- Consumes: `/api/admin/members/export` from Task 4 and existing admin APIs.
- Produces: `/admin/events/:id` route and `AdminEventPage`.

- [ ] **Step 1: Write failing tests**

Assert CSV URL is `/api/admin/members/export`, reference header/button/filter copy, drag-reorder markup, roster table, event detail/check-in markup and manual QR fallback.

- [ ] **Step 2: Run them and confirm failure**

Run the named tests. Expected: FAIL.

- [ ] **Step 3: Port markup and add the route**

Copy the reference admin bodies/classes; keep all server-side API calls, RBAC gating, audit and transaction-backed behavior unchanged.

- [ ] **Step 4: Verify visual parity**

Run: `pnpm test && pnpm e2e --project=visual --grep "admin/(members|committee|wings|events)"`. Expected: PASS at both viewports.

- [ ] **Step 5: Commit**

Commit in `diu-sec-web`.

### Task 13: Admin A-06 through A-12 pages

**Files:**
- Modify: `diu-sec-web/src/features/{certificates,magazine,projects,hall-of-fame,notices,resources,partners,gallery,access}/*Admin*.tsx`, including `AdminAuditPage.tsx`
- Modify tests: `certificates-view.test.ts`, `magazine-view.test.ts`, `projects-view.test.ts`, `hall-of-fame-view.test.ts`, `notices-view.test.ts`, `resources-view.test.ts`, `partners-view.test.ts`, `gallery-view.test.ts`, `access-view.test.ts`

**Interfaces:**
- Consumes: existing admin APIs and `VerifyDto` revoke metadata from Task 4 where rendered.
- Produces: exact markup for the remaining 10 admin routes.

- [ ] **Step 1: Write failing tests**

Assert reference table columns, filter labels, status pills, revoke metadata, article moderation copy, role gating presentation and audit filters.

- [ ] **Step 2: Run them and confirm failure**

Run the nine named test files. Expected: FAIL.

- [ ] **Step 3: Port markup**

Copy reference JSX/classes; keep presentation-only A-12 gating and preserve all API-enforced RBAC.

- [ ] **Step 4: Verify visual parity**

Run: `pnpm test && pnpm e2e --project=visual --grep "admin/(certificates|magazine|projects|hall-of-fame|notices|resources|sponsors|gallery|access|audit)"`. Expected: PASS at both viewports.

- [ ] **Step 5: Commit**

Commit in `diu-sec-web`.

### Task 14: Final zero-diff gate and cutover guard

**Files:**
- Modify: `diu-sec/docs/superpowers/plans/2026-11-29-live-cutover.md`, `diu-sec/docs/DECISIONS.md`
- No application code changes expected.

**Interfaces:**
- Consumes: all prior tasks.

- [x] **Step 1: Run the full web verification**

From `diu-sec-web`, with `AUTH_SECRET` sourced from `../diu-sec-api/.env`: `pnpm test && pnpm lint && pnpm typecheck && pnpm build && pnpm e2e && pnpm e2e --project=visual`. Expected: all PASS, zero pixel diff.

- [x] **Step 2: Run the full API verification**

From `diu-sec-api`: `pnpm test && pnpm lint && pnpm typecheck && pnpm build`. Expected: all PASS.

- [x] **Step 3: Recompute baseline integrity**

Restart `diu-sec` and `diu-sec-api` with `VISUAL_FIXED_TIME=2026-11-29T12:00:00Z NODE_OPTIONS="--require /abs/path/diu-sec-web/e2e/fake-now.cjs"` and `cp -rn diu-sec-api/uploads/. diu-sec/public/uploads/` so server-side `new Date()` and throwaway e2e uploads are identical for both apps. Re-run `VISUAL_BASE_URL=http://localhost:3003 pnpm e2e --project=visual --update-snapshots`, commit the snapshots, then re-run the SPA gate and `git diff --exit-code -- e2e/visual.spec.ts-snapshots`. Expected: no snapshot changes.

- [x] **Step 4: Update cutover docs**

Record that exact visual parity passed, list the passing commits, and keep cutover blocked on the separate hosting/origin/OAuth decisions. Do not deploy or mutate production.

- [x] **Step 5: Commit**

Commit docs in `diu-sec`.

**Task 14 result (2026-11-29):** PASS. API 28 files / 380 tests plus lint, typecheck, build; web 28 files / 178 tests plus lint, typecheck, build; visual gate 80/80 at zero pixel diff. Three consecutive reference captures produced the same SHA-256 of all 80 PNGs, and `git diff --exit-code -- e2e/visual.spec.ts-snapshots` passed. The fake-clock preload needed static `Date.parse`/`Date.UTC`, and the harness now blocks the reference export prefetch that wrote audit rows between captures (decision #140). Conventional e2e must not run between capture and gate.
