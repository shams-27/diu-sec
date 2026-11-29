# Step 4 — magazine, projects, hall of fame, notices Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add public modules 06/07/08/10 and admin modules A-07/A-08/A-09/A-10 to the React + Express rewrite with full API/web parity.

**Architecture:** API first, then web, one feature per SDD task. Routers use shared Zod schemas from `@diu-sec/contracts`, `requireUser` + `assertCan` on every admin route, and return typed DTOs; web pages consume only `apiGet`/`apiPost` and re-exported contract types.

**Tech Stack:** Express 5, Prisma 6, PostgreSQL, Zod 3, local base64 uploads; React 19, React Router 7, Vite 8, Tailwind 4, Vitest, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-11-28-step4-content-cms.md`

## Global Constraints

- No commits, pushes, remotes or worktrees in either repo; stage files only. Current ruling is uncommitted work until parity.
- Single validator/regex source: `diu-sec-api/src/packages/contracts/src/validators.ts`. No duplicate ID/email/cert/GitHub/URL/review schemas in either repo.
- Every mutation: authenticate (`requireUser`) → authorize (`requireModule`/`assertCan`) → Zod validate → write (transaction when multi-step) → `writeAudit()`. AuditLog is append-only.
- RBAC matrix from `src/shared/rbac.ts`: `magazine`, `hallOfFame`, `notices` allow SUPER_ADMIN/GENERAL_SECRETARY/PUBLICATION_EDITOR write and deny WING_LEAD; `projects` allows all four roles write; hide UI is never the guard.
- Backend never imports React; frontend never imports Prisma or backend runtime code; no raw Prisma objects in API responses.
- Web pages: mobile-first ≥360px, keyboard accessible, loading/empty/error-with-retry states, design tokens from `diu-sec-web/docs/design-system.md`, reduced-motion opt-out, no new component library.
- No new dependency this phase. Uploads stay JSON base64 under `diu-sec-api/uploads`; images ≤5 MB, PDFs ≤25 MB.
- Carry-over decisions: no public article submission; `publishedAt` defines publication; edit keeps existing uploads unless replaced; GitHub is format-validated only; one `tag` filter matches tags and tech stack; rejected projects cannot be featured; notices have no delete endpoint.
- Verify with API `pnpm test && pnpm lint && pnpm typecheck && pnpm build`; web `pnpm test && pnpm lint && pnpm typecheck && pnpm build && pnpm e2e`, sourcing `AUTH_SECRET` from `../diu-sec-api/.env` without printing it.

## Review Focus

1. Publication Editor and Wing Lead RBAC — Tasks 2/4/6/8 assert allowed and denied admin writes with no DB mutation on denial.
2. Draft/expired/future visibility — Task 2 asserts unpublished issues and non-approved articles are hidden; Task 8 asserts future and expired notices are hidden while pinned-first ordering holds.
3. Upload safety and rollback — Task 1 rejects wrong MIME/oversize PDFs; Tasks 2/6 delete only newly written files when the DB write fails.
4. Content integrity — Task 2 maps duplicate issue numbers to 409 with cleanup and requires an issue for approval; Task 4 forbids featuring a rejected project and validates GitHub format without a network call.
5. Filter and ordering semantics — Task 4 asserts one tag filter matches tags and tech stack; Task 6 asserts category filter and year/person ordering; Task 8 asserts UTC schedule boundaries and `expireAt > publishAt`.

---

### Task 1: Contracts DTOs and PDF upload storage

**Files:**
- Modify: `diu-sec-api/src/packages/contracts/src/dto.ts`
- Modify: `diu-sec-api/src/shared/storage.ts`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/storage.test.ts`

**Interfaces:**
- Consumes: `MAX_IMAGE_BYTES`, `MAX_PDF_BYTES` from contracts; `HttpError` from `src/shared/errors.ts`.
- Produces: `savePdfUpload(dataUrl: string, prefix: string): Promise<string>` returning `/uploads/<prefix>-<random>.pdf`; DTO types `MagazineIssueDto`, `MagazineArticleDto`, `MagazineIssueDetailDto`, `MagazineAdminIssueDto`, `MagazineAdminDto`, `ProjectDto`, `HallOfFameEntryDto`, `NoticeDto`, `NoticeAdminDto` exported from `@diu-sec/contracts`; `express.json` limit covers a 25 MB base64 PDF.

- [ ] **Step 1: Write failing tests** in `tests/storage.test.ts`: `savePdfUpload` accepts a small `data:application/pdf;base64,...` URL and writes a `.pdf` under `uploads/`; rejects non-PDF MIME, >25 MB bytes, non-base64 input and a prefix containing `../` with `HttpError`; `removeUpload` ignores paths outside `uploads/`. Add a structural assertion that `dto.ts` exports the nine DTO names above and that `app.ts` uses `Math.max(MAX_IMAGE_BYTES, MAX_PDF_BYTES)` for the JSON body limit.
- [ ] **Step 2: Run `pnpm test tests/storage.test.ts`; expect FAIL** (helper/DTO exports missing).
- [ ] **Step 3: Implement** `savePdfUpload` with the existing `DATA_URL`/`SAFE_PREFIX` pattern, `MAX_PDF_BYTES`, `application/pdf` MIME check, `randomBytes` filename and `writeFile`; add the DTO interfaces with ISO-string dates, typed arrays and no Prisma types; raise the JSON body limit using `Math.max(MAX_IMAGE_BYTES, MAX_PDF_BYTES)`.
- [ ] **Step 4: Run `pnpm test tests/storage.test.ts`; expect PASS.** Then run API gates; expect PASS.
- [ ] **Step 5: Stage only** (`git add` the four files); do not commit.

### Task 2: API magazine (A-07 + module 06)

**Files:**
- Create: `diu-sec-api/src/features/magazine/{router.ts,queries.ts,service.ts}`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/magazine.test.ts`

**Interfaces:**
- Consumes: `magazineIssueSchema`, `articleModerationSchema`, `savePdfUpload`, `saveImageUpload`, `removeUpload`, `requireUser`, `requireModule`, `writeAudit`.
- Produces: `magazineRouter` at `/api/magazine` and `adminMagazineRouter` at `/api/admin/magazine`; `getMagazinePage()`, `getMagazineIssueDetail(issueId: string)`, `getMagazineAdminData()`, `upsertMagazineIssue(data, actorId, action)`, `moderateArticle(input, actorId)`.

- [ ] **Step 1: Write failing tests** with mocked Prisma: public list returns only published issues ordered featured-first then number desc; detail returns only APPROVED articles newest first; admin payload contains all issues with article counts and SUBMITTED articles; create/update writes an audit row and keeps existing URLs when no upload is sent; duplicate issue number maps P2002 to 409 and removes only new uploads; article approval requires `issueId`, applies optional title/body and audits; WING_LEAD gets 403 from every admin route; PUBLICATION_EDITOR succeeds.
- [ ] **Step 2: Run `pnpm test tests/magazine.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** `queries.ts` (public/admin reads), `service.ts` (transaction + audit + P2002 translation) and `router.ts` (`GET /`, `GET /:issueId`, `GET /admin`, `POST /admin`, `POST /admin/articles/:id/moderate`). Router resolves base64 uploads before the service call and removes them on failure. Mount both routers in `app.ts`.
- [ ] **Step 4: Run `pnpm test tests/magazine.test.ts`; expect PASS.** Then run API gates; expect PASS.
- [ ] **Step 5: Stage only.**

### Task 3: Web magazine pages (module 06 + A-07)

**Files:**
- Create: `diu-sec-web/src/features/magazine/{MagazinePage.tsx,MagazineIssuePage.tsx,AdminMagazinePage.tsx}`
- Modify: `diu-sec-web/src/app/router.tsx`
- Test: `diu-sec-web/tests/magazine-view.test.ts`

**Interfaces:**
- Consumes: `MagazineIssueDto`, `MagazineArticleDto`, `MagazineIssueDetailDto`, `MagazineAdminDto` from `src/shared/contracts.ts`; `apiGet`, `apiPost`, `ApiError`, `useSession`.
- Produces: `/magazine`, `/magazine/:issueId`, `/admin/magazine` routes inside the existing shells.

- [ ] **Step 1: Write failing view tests** with `renderToStaticMarkup`: list renders empty/loading/error states and a featured badge; issue detail splits article bodies on blank lines and links the PDF URL; admin issue form exposes `number`, `title`, `pdf`, `cover`, `featured`, `publishedAt`; moderation form exposes `decision`, `issueId`, `title`, `body`.
- [ ] **Step 2: Run `pnpm test tests/magazine-view.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** three pages with pure exported view subcomponents, `useEffect` fetch state, native forms, file inputs converted to base64 for upload fields, and role-gated write controls. Keep all authorization in the API.
- [ ] **Step 4: Run `pnpm test tests/magazine-view.test.ts`; expect PASS.** Then run web gates; expect PASS.
- [ ] **Step 5: Stage only.**

### Task 4: API projects (A-08 + module 08)

**Files:**
- Create: `diu-sec-api/src/features/projects/{router.ts,queries.ts,service.ts}`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/projects.test.ts`

**Interfaces:**
- Consumes: `projectSchema`, `projectReviewSchema`, `projectFilterSchema`, `requireUser`, `requireModule`, `writeAudit`.
- Produces: `projectsRouter` at `/api/projects` and `adminProjectsRouter` at `/api/admin/projects`; `getProjectsPage(tag?: string)`, `getAdminProjects()`, `upsertProject(data, actorId, action)`, `reviewProject(input, actorId)`.

- [ ] **Step 1: Write failing tests** with mocked Prisma and `global.fetch`: public list returns only APPROVED projects ordered featured-first then newest; `tag` matches either `tags` or `techStack`; `githubUrl` rejects `javascript:` and non-GitHub URLs with 400 and never calls `fetch`; admin create/update audits; review sets APPROVED/REJECTED and cannot set `featured` on a REJECTED project; WING_LEAD and PUBLICATION_EDITOR writes succeed.
- [ ] **Step 2: Run `pnpm test tests/projects.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** queries, service and router (`GET /`, `GET /admin`, `POST /admin`, `POST /admin/:id/review`) using the shared schemas and `requireModule(actor, "projects", ...)`. Mount both routers in `app.ts`.
- [ ] **Step 4: Run `pnpm test tests/projects.test.ts`; expect PASS.** Then run API gates; expect PASS.
- [ ] **Step 5: Stage only.**

### Task 5: Web projects pages (module 08 + A-08)

**Files:**
- Create: `diu-sec-web/src/features/projects/{ProjectsPage.tsx,AdminProjectsPage.tsx}`
- Modify: `diu-sec-web/src/app/router.tsx`
- Test: `diu-sec-web/tests/projects-view.test.ts`

**Interfaces:**
- Consumes: `ProjectDto` from `src/shared/contracts.ts`; `apiGet`, `apiPost`, `ApiError`, `useSession`.
- Produces: `/projects` and `/admin/projects` routes.

- [ ] **Step 1: Write failing view tests**: public page renders empty/loading/error states, a single tag filter, featured badge, GitHub and demo links and contributor list; admin form exposes `title`, `description`, `githubUrl`, `demoUrl`, `techStack`, `contributors`, `tags`, `status`, `featured`; review buttons expose `decision` and `featured`.
- [ ] **Step 2: Run `pnpm test tests/projects-view.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** both pages with the existing card/form patterns, native controls, fetch state and role-gated presentation.
- [ ] **Step 4: Run `pnpm test tests/projects-view.test.ts`; expect PASS.** Then run web gates; expect PASS.
- [ ] **Step 5: Stage only.**

### Task 6: API hall of fame (A-09 + module 07)

**Files:**
- Create: `diu-sec-api/src/features/hall-of-fame/{router.ts,queries.ts,service.ts}`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/hall-of-fame.test.ts`

**Interfaces:**
- Consumes: `hallOfFameSchema`, `hallOfFameFilterSchema`, `saveImageUpload`, `removeUpload`, `requireUser`, `requireModule`, `writeAudit`.
- Produces: `hallOfFameRouter` at `/api/hall-of-fame` and `adminHallOfFameRouter` at `/api/admin/hall-of-fame`; `getHallOfFamePage(category?: string)`, `getAdminHallOfFame()`, `upsertHallOfFameEntry(data, actorId, action)`.

- [ ] **Step 1: Write failing tests** with mocked Prisma: public list returns only verified entries, filters by category and orders year desc then person name asc; admin list returns all; create/update writes an audit row and removes a newly uploaded image when the DB write fails; unknown category yields 400; WING_LEAD gets 403 and PUBLICATION_EDITOR succeeds.
- [ ] **Step 2: Run `pnpm test tests/hall-of-fame.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** queries, service and router (`GET /`, `GET /admin`, `POST /admin`) using shared schemas; router resolves optional image upload before the service call and removes it on failure; mount both routers in `app.ts`.
- [ ] **Step 4: Run `pnpm test tests/hall-of-fame.test.ts`; expect PASS.** Then run API gates; expect PASS.
- [ ] **Step 5: Stage only.**

### Task 7: Web hall of fame pages (module 07 + A-09)

**Files:**
- Create: `diu-sec-web/src/features/hall-of-fame/{HallOfFamePage.tsx,AdminHallOfFamePage.tsx}`
- Modify: `diu-sec-web/src/app/router.tsx`
- Test: `diu-sec-web/tests/hall-of-fame-view.test.ts`

**Interfaces:**
- Consumes: `HallOfFameEntryDto` from `src/shared/contracts.ts`; `apiGet`, `apiPost`, `ApiError`, `useSession`.
- Produces: `/hall-of-fame` and `/admin/hall-of-fame` routes.

- [ ] **Step 1: Write failing view tests**: public page renders empty/loading/error states and category chips; cards show verified entries with year/person/title; admin form exposes `category`, `title`, `personName`, `year`, `description`, `image`, `verified`.
- [ ] **Step 2: Run `pnpm test tests/hall-of-fame-view.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** both pages with native controls, fetch state, optional base64 image input and role-gated presentation.
- [ ] **Step 4: Run `pnpm test tests/hall-of-fame-view.test.ts`; expect PASS.** Then run web gates; expect PASS.
- [ ] **Step 5: Stage only.**

### Task 8: API notices (A-10 + module 10)

**Files:**
- Create: `diu-sec-api/src/features/notices/{router.ts,queries.ts,service.ts}`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/notices.test.ts`

**Interfaces:**
- Consumes: `noticeSchema`, `noticeFilterSchema`, `requireUser`, `requireModule`, `writeAudit`.
- Produces: `noticesRouter` at `/api/notices` and `adminNoticesRouter` at `/api/admin/notices`; `getNoticesPage(category?: string)`, `getAdminNotices()`, `upsertNotice(data, actorId, action)`.

- [ ] **Step 1: Write failing tests** with mocked Prisma and a fixed clock: public list excludes future and expired notices, applies category, and orders pinned-first then `publishAt` desc; admin list returns all; create/update writes an audit row; `expireAt <= publishAt` and a non-UTC datetime yield 400; WING_LEAD gets 403 and PUBLICATION_EDITOR succeeds.
- [ ] **Step 2: Run `pnpm test tests/notices.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** queries, service and router (`GET /`, `GET /admin`, `POST /admin`) using the shared UTC schema and `noticeSchema`; no delete route. Mount both routers in `app.ts`.
- [ ] **Step 4: Run `pnpm test tests/notices.test.ts`; expect PASS.** Then run API gates; expect PASS.
- [ ] **Step 5: Stage only.**

### Task 9: Web notices, shell navigation and content e2e

**Files:**
- Create: `diu-sec-web/src/features/notices/{NoticesPage.tsx,AdminNoticesPage.tsx}`
- Modify: `diu-sec-web/src/app/router.tsx`
- Modify: `diu-sec-web/src/shared/shell/{PublicShell.tsx,AdminShell.tsx}`
- Create: `diu-sec-web/e2e/content-cms.spec.ts`
- Test: `diu-sec-web/tests/notices-view.test.ts`
- Modify: `diu-sec-web/tests/shells.test.ts`

**Interfaces:**
- Consumes: `NoticeDto`, `NoticeAdminDto` from `src/shared/contracts.ts`; `apiGet`, `apiPost`, `ApiError`, `useSession`; existing Playwright admin cookie helper from `e2e/helpers.ts`.
- Produces: `/notices` and `/admin/notices` routes; all eight new public/admin shell links; one content-CMS e2e flow.

- [ ] **Step 1: Write failing tests**: view test covers empty/loading/error states, pinned-first rendering, category filter and admin fields `title`, `body`, `category`, `pinned`, `publishAt`, `expireAt`; `shells.test.ts` asserts public links to `/magazine`, `/projects`, `/hall-of-fame`, `/notices` and admin links to `/admin/magazine`, `/admin/projects`, `/admin/hall-of-fame`, `/admin/notices`; e2e asserts an admin approves a project and schedules a notice, then the public pages show them and an expired notice does not.
- [ ] **Step 2: Run `pnpm test tests/notices-view.test.ts tests/shells.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** both notice pages, register the routes and add the shell links. Implement the e2e with the seeded admin cookie, throwaway content and cleanup.
- [ ] **Step 4: Run focused tests, then full web gates (`pnpm test && pnpm lint && pnpm typecheck && pnpm build && pnpm e2e`); expect PASS.**
- [ ] **Step 5: Stage only.** Then perform the whole-branch review and fresh final verification before handoff.
