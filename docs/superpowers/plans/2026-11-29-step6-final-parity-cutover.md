# Step 6 — Final parity, hardening and cutover Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish A-01…A-12 parity, add public SEO/OG prerendering, verify hardening and accessibility, and document deployment/cutover for the React + Express rewrite.

**Architecture:** API first: add A-12 role management on the existing Express/Prisma core, then web pages that consume only typed DTOs. Add a Node-only post-build step that emits static route HTML with metadata, then run a focused a11y/hardening sweep and write deployment/cutover docs. One feature per SDD task with a fresh implementer, reviewer, and final whole-branch review.

**Tech Stack:** Express 5, Prisma 6, PostgreSQL, Zod 3, Auth.js-compatible HMAC cookies; React 19, React Router 7, Vite 8, Tailwind 4, Vitest, Playwright. Node built-ins only for prerendering; no new dependency.

**Spec:** `docs/superpowers/specs/2026-11-28-step6-final-parity-cutover-design.md`

## Global Constraints

- No commits, pushes, remotes or worktrees in `diu-sec-api` or `diu-sec-web`; stage files only. Never stage exact `.env` or `dist/`.
- Single validator/regex source: `diu-sec-api/src/packages/contracts/src/validators.ts`. Reuse `roleAssignmentSchema`; no duplicate validator or regex. Add DTOs only to `dto.ts`.
- Every mutation: authenticate (`requireUser`) → authorize (`requireModule`) → Zod validate → write (transaction when multi-step) → `writeAudit()`. AuditLog is append-only; no edit/delete route.
- RBAC from `src/shared/rbac.ts`: `access` is SUPER_ADMIN-only; `audit` is read-only for SUPER_ADMIN and GENERAL_SECRETARY. Hiding UI is never the guard.
- A role change must not demote or clear the last remaining SUPER_ADMIN; the check runs inside the transaction.
- Backend never imports React; frontend never imports Prisma or backend runtime code. API responses never expose raw Prisma rows; dates in DTOs are ISO strings.
- Web pages: mobile-first ≥360px, keyboard accessible, loading/empty/error-with-retry states, existing blue/brutalist tokens from `diu-sec-web/docs/design-system.md`, reduced-motion safe, no new component library.
- SEO build emits metadata-only static HTML for the 14 module entry paths, excluding dynamic detail routes; no database or browser is needed at build time. `SITE_URL` is a build-time variable with a localhost default.
- Verify with API `pnpm test && pnpm lint && pnpm typecheck && pnpm build`; web `pnpm test && pnpm lint && pnpm typecheck && pnpm build && CI=1 pnpm e2e`, sourcing `AUTH_SECRET` from `../diu-sec-api/.env` without printing it.
- After editing contracts, run `pnpm prepare` in `diu-sec-api` so both repos see emitted declarations.

## Review Focus

1. Last-admin lockout — Task 1 asserts a 409 and no update/audit when the target is the only SUPER_ADMIN being demoted or role-cleared.
2. Privilege escalation — Task 1 asserts a GENERAL_SECRETARY cannot call `PATCH /api/admin/access/:id` and no DB work or audit happens on denial; Task 2 hides those controls and shows a not-allowed state.
3. Malformed role input — Task 1 asserts a body with an unknown role or `wingId: 0` returns 400 before any DB write or audit.
4. Small-screen and keyboard access — Task 4 asserts no horizontal overflow at 360px on all 14 public entry paths and that the first Tab reaches the skip link.
5. Build-time safety — Task 3 asserts exactly 14 static paths, no dynamic/admin/health paths in sitemap, and that `dist/index.html` is the only input to the prerender script.

---

### Task 1: A-12 API — access and audit DTOs, role management

**Files:**
- Modify: `diu-sec-api/src/packages/contracts/src/dto.ts`
- Create: `diu-sec-api/src/features/access/{queries.ts,service.ts,router.ts}`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/access.test.ts`

**Interfaces:**
- Consumes: `roleAssignmentSchema` (`{ userId, role, wingId }`), `requireUser`, `requireModule`, `writeAudit`, `AdminActor`, `prisma`, `dto.AuditLogDto`.
- Produces: `dto.AccessUserDto` (`id`, `email`, `name`, `role`, `wingId`, `wingName`), `dto.AccessPageDto` (`{ users: AccessUserDto[] }`), `dto.AuditPageDto` (`{ rows: AuditLogDto[] }`); `getAccessUsers(actor, db?)`, `assignRole(actor, userId, input, db?)`, and `accessRouter` mounted at `/api/admin/access`.

- [x] **Step 1: Write failing structural and behavior tests** in `tests/access.test.ts`:
  - `dto.ts` declares `AccessUserDto`, `AccessPageDto`, `AuditPageDto` with exact fields and no Prisma import.
  - `GET /api/admin/access` as SUPER_ADMIN returns `{ users }`, maps all `User` rows to the six-field DTO, and strips `createdAt`/`updatedAt`.
  - `GET` as GENERAL_SECRETARY returns 403 with `user.findMany` not called.
  - `PATCH /api/admin/access/:id` as SUPER_ADMIN updates `role`/`wingId` inside `$transaction`, writes one `AuditLog` row with `UPDATE`, entity `User`, `before`/`after` snapshots of `{ role, wingId }`, and returns 200 with the DTO.
  - `PATCH` that demotes or role-clears the only SUPER_ADMIN returns 409, with no `user.update` and no audit.
  - `PATCH` with `role: "NOPE"` or `wingId: 0` returns 400, with no DB write and no audit.
- [x] **Step 2: Run `pnpm test tests/access.test.ts`; expect FAIL.** Record the failure output in the task report.
- [x] **Step 3: Implement DTOs and the feature.** `getAccessUsers` calls `requireModule(actor, "access", "read")`, reads all `User` rows with a wing relation, and maps to DTOs. `assignRole` calls `requireModule(actor, "access", "write")`, then inside a serializable transaction reads the target and counts SUPER_ADMIN rows, rejects the last-admin demotion with `HttpError(409, "Cannot remove the last SUPER_ADMIN")`, updates with `{ role, wingId: role ? (input.wingId ?? null) : null }`, writes audit, and returns the DTO. `accessRouter` authenticates, injects `userId: req.params.id` into the parsed body, validates with `roleAssignmentSchema`, and calls the service. Mount it in `app.ts`.
- [x] **Step 4: Run `pnpm test tests/access.test.ts`; expect PASS.**
- [x] **Step 5: Run `pnpm prepare`, then API `pnpm test && pnpm lint && pnpm typecheck && pnpm build`; expect PASS.** Web `pnpm typecheck` must also pass.
- [x] **Step 6: Stage only** `dto.ts`, the three access files, `app.ts`, and `tests/access.test.ts`; do not commit.

### Task 2: A-12 web — access page, audit page and nav

**Files:**
- Create: `diu-sec-web/src/features/access/{AdminAccessPage.tsx,AdminAuditPage.tsx}`
- Modify: `diu-sec-web/src/shared/shell/AdminShell.tsx`, `diu-sec-web/src/app/router.tsx`
- Test: `diu-sec-web/tests/access-view.test.ts`

**Interfaces:**
- Consumes: `dto.AccessPageDto`, `dto.AccessUserDto`, `dto.AuditPageDto`, `dto.AuditLogDto`, `SessionUser`, `apiGet`, `apiRequest`, `ApiError`, `useSession`.
- Produces: `canReadAccess(user)`, `canWriteAccess(user)`, `canReadAudit(user)`, `accessMessageFor(error, fallback)`, `AccessList`, `accessPayload(formData)`, `auditMessageFor(error, fallback)`, `AuditList`, `adminNavFor(user)`. Routes `/admin/access` and `/admin/audit` render inside `ProtectedRoute` + `AdminShell`.

- [x] **Step 1: Write failing tests** in `tests/access-view.test.ts` using `renderToStaticMarkup`:
  - `canReadAccess`/`canWriteAccess` are true only for SUPER_ADMIN; `canReadAudit` is true for SUPER_ADMIN and GENERAL_SECRETARY only.
  - `accessPayload(new FormData(...))` returns `{ userId, role, wingId }`; an empty role becomes `null` and an empty wing becomes `""`.
  - `AccessList` renders email, role and wing name for a row, and "No users found" for an empty list.
  - `AuditList` renders action/entity/actor/createdAt for a row, and "No audit entries" for an empty list.
  - `accessMessageFor`/`auditMessageFor` return an `ApiError.message` and the supplied fallback for a generic `Error`.
  - `adminNavFor(user)` includes Access only for SUPER_ADMIN and Audit for SUPER_ADMIN/GENERAL_SECRETARY, while keeping all 13 existing links.
- [x] **Step 2: Run `pnpm test tests/access-view.test.ts`; expect FAIL.**
- [x] **Step 3: Implement the pages and nav.** `AdminAccessPage` loads `/api/admin/access`, shows loading/empty/retryable error states, renders only editable rows for a SUPER_ADMIN, and uses `apiRequest` with `method: "PATCH"` on save, then refetches. `AdminAuditPage` loads `/api/admin/audit?action=&entity=&email=&from=&to=`, renders the filters and read-only table, and has no mutation controls. Both routes show a not-allowed state before any API call when the role lacks read permission. `AdminShell` renders `adminNavFor(session user)`; keep all earlier links and add Access/Audit in that order before Sign out.
- [x] **Step 4: Run `pnpm test tests/access-view.test.ts`; expect PASS.**
- [x] **Step 5: Run web `pnpm test && pnpm lint && pnpm typecheck && pnpm build`; expect PASS.**
- [x] **Step 6: Stage only** the two feature folders, `AdminShell.tsx`, `router.tsx`, and `tests/access-view.test.ts`; do not commit.

### Task 3: SEO metadata and static route prerender

**Files:**
- Create: `diu-sec-web/src/app/seo.ts`, `diu-sec-web/scripts/prerender.mjs`
- Modify: `diu-sec-web/package.json`, `diu-sec-web/.env.example`
- Test: `diu-sec-web/tests/seo.test.ts`

**Interfaces:**
- Consumes: Node built-ins `fs`/`path`, built `dist/index.html`, process env `SITE_URL` (default `http://localhost:5173`).
- Produces: `PUBLIC_ROUTES` (14 `{ path, title, description }` entries), `seoFor(path)`, `buildHtml(shell, meta)`, `sitemapXml(siteUrl)`, `robotsTxt(siteUrl)`, and a `build` script that runs `node scripts/prerender.mjs` after Vite.

- [x] **Step 1: Write failing tests** in `tests/seo.test.ts`:
  - `PUBLIC_ROUTES` has exactly the 14 module entry paths from README and contains no `:` segment, `/admin` or `/health`.
  - `seoFor("/committee")` returns title/description/canonical path and `ogImage: "/sec_logo.png"`.
  - `buildHtml` injects `<title>`, `name="description"`, `rel="canonical"`, `og:title`, `og:description`, `og:image`, and `og:type` into a minimal shell without duplicating an existing `<head>`.
  - `sitemapXml("https://sec.example")` contains exactly 14 `<loc>` entries and no dynamic paths; `robotsTxt` contains `Allow: /` and the sitemap URL.
- [x] **Step 2: Run `pnpm test tests/seo.test.ts`; expect FAIL.**
- [x] **Step 3: Implement `src/app/seo.ts` and `scripts/prerender.mjs`.** The script reads `dist/index.html`, writes `dist/<route>/index.html` for every entry path, writes `dist/sitemap.xml` and `dist/robots.txt`, exports the pure helpers for tests, and only runs `main()` when executed directly. Change `package.json` build to `tsc -b && vite build && node scripts/prerender.mjs`; add `SITE_URL=http://localhost:5173` to `.env.example` as a build-time-only value.
- [x] **Step 4: Run `pnpm test tests/seo.test.ts`; expect PASS.**
- [x] **Step 5: Run web `pnpm test && pnpm lint && pnpm typecheck && pnpm build`; expect PASS, and assert `dist/committee/index.html`, `dist/sitemap.xml` and `dist/robots.txt` exist.** Never stage `dist/`.
- [x] **Step 6: Stage only** `seo.ts`, `prerender.mjs`, `package.json`, `.env.example` and `tests/seo.test.ts`; do not commit.

### Task 4: Hardening and accessibility sweep

**Files:**
- Create: `diu-sec-web/tests/hardening.test.ts`, `diu-sec-web/e2e/hardening.spec.ts`
- Modify: only a feature file when a verified defect is found; name it in the report.

**Interfaces:**
- Consumes: `PUBLIC_ROUTES` from Task 3, Playwright `page`, `src/styles/globals.css`, existing rate-limit/honeypot tests.
- Produces: one focused a11y/e2e pass; no new shared API.

- [x] **Step 1: Write failing checks.** Unit test: `globals.css` contains an `@media (prefers-reduced-motion: reduce)` block that disables motion utilities. Playwright: one test visits all 14 public entry paths at 360×800 and asserts `document.documentElement.scrollWidth <= window.innerWidth + 1`; a second test presses Tab on `/` and asserts the focused element is the "Skip to content" link; a third asserts the signed-in admin can reach `/admin/access` and `/admin/audit` headings with the seeded super-admin cookie from `e2e/helpers.ts`.
- [x] **Step 2: Run `pnpm test tests/hardening.test.ts` and `CI=1 pnpm e2e e2e/hardening.spec.ts` with `AUTH_SECRET` sourced silently; expect FAIL.** Record exact failures.
- [x] **Step 3: Fix only the defects those checks reveal** in the owning file. Do not redesign existing pages or add dependencies. Re-run the focused checks until green.
- [x] **Step 4: Run web `pnpm test && pnpm lint && pnpm typecheck && pnpm build && CI=1 pnpm e2e`; expect PASS.**
- [x] **Step 5: Stage only** the new test files and any verified defect fix; do not commit.

### Task 5: Deployment, cutover docs and decision log

**Files:**
- Create: `diu-sec-api/docs/deployment.md`, `diu-sec-web/docs/deployment.md`
- Modify: `diu-sec/docs/DECISIONS.md`
- Test: none; documentation is verified by review and a grep assertion in the task report.

**Interfaces:**
- Consumes: settled design decisions and the verified build/e2e commands.
- Produces: two deployment guides and decision rows 124–127 dated 2026-11-29.

- [x] **Step 1: Write `diu-sec-api/docs/deployment.md`** with env vars, `pnpm prisma migrate deploy`, `BOOTSTRAP_ONLY=true pnpm prisma:seed`, the `uploads/` volume at `/uploads`, health check, Node start command, reverse-proxy rule that overwrites `x-forwarded-for`, and backup note.
- [x] **Step 2: Write `diu-sec-web/docs/deployment.md`** with `SITE_URL=... pnpm build`, nginx static root and SPA fallback, `/api` and `/uploads` proxying to Express, and the generated prerendered route files.
- [x] **Step 3: Append exactly four rows** to `docs/DECISIONS.md`, numbered 124–127, dated 2026-11-29: reuse `roleAssignmentSchema` and list all users; metadata-only prerender with `/sec_logo.png` and build-time `SITE_URL`; A-12 presentation gating with server RBAC authoritative; cutover callback URLs, write freeze and cookie non-migration.
- [x] **Step 4: Verify by grep** that both guides exist, the decision rows are 124–127, and no earlier row changed. Report the exact command and output.
- [x] **Step 5: Stage only** the two guides and `DECISIONS.md`; do not commit.

### Task 6: Final verification and whole-branch review

**Files:** none; stage any fixes found by review.

**Interfaces:**
- Consumes: all staged Step 6 files plus the Step 1–5 staged baseline.
- Produces: final handoff state with no Critical/Important findings.

- [x] **Step 1: Run API gates** `pnpm test && pnpm lint && pnpm typecheck && pnpm build`; expect PASS.
- [x] **Step 2: Run web gates with secret silent** `set -a; . ../diu-sec-api/.env; set +a; pnpm test && pnpm lint && pnpm typecheck && pnpm build && CI=1 pnpm e2e`; expect PASS.
- [x] **Step 3: Check index hygiene** across all three repos: no exact `.env` and no `dist/` staged; report staged counts.
- [x] **Step 4: Generate the staged diff package** from the pre-Step-6 base to the current head labels and dispatch one fresh whole-branch reviewer with the spec, deferred minors from Step 5, and all controller rulings.
- [x] **Step 5: Fix any Critical/Important finding, re-run the affected gates, restage, and record the outcome** in `.superpowers/sdd/2026-11-29-step6-final-parity-cutover/progress.md`. Do not commit.
