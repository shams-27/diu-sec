# Step 5 — supporting modules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add public modules 11–14 (resources, partners, gallery, FAQ/contact) and admin module A-11 to the React + Express rewrite with full API/web parity.

**Architecture:** API first, then web, one feature per SDD task with a fresh implementer and reviewer. API routes use existing Zod schemas from `@diu-sec/contracts`, `requireUser` + `requireModule` on every admin route, transaction-time audit snapshots, and typed DTOs; web pages consume only `apiGet`/`apiPost` and web-safe contract types.

**Tech Stack:** Express 5, Prisma 6, PostgreSQL, Zod 3, local base64 image uploads; React 19, React Router 7, Vite 8, Tailwind 4, Vitest, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-11-28-step5-supporting-modules.md`

## Global Constraints

- No commits, pushes, remotes or worktrees in either repo; stage files only. Uncommitted work stays until parity.
- Single validator/regex source: `diu-sec-api/src/packages/contracts/src/validators.ts`. Reuse `resourceSchema`, `resourceFilterSchema`, `sponsorSchema`, `galleryAlbumSchema`, `galleryPhotoSchema`, `galleryFilterSchema`, `contactSchema`; no duplicate schemas or regexes.
- Every mutation: authenticate (`requireUser`) → authorize (`requireModule`) → Zod validate → write (transaction when multi-step) → `writeAudit()`. AuditLog is append-only; no delete endpoints this step.
- RBAC from `src/shared/rbac.ts`: `resources` writable by SUPER_ADMIN/GENERAL_SECRETARY/WING_LEAD, `sponsors` only by SUPER_ADMIN/GENERAL_SECRETARY, `gallery` by SUPER_ADMIN/GENERAL_SECRETARY/PUBLICATION_EDITOR, `faq` read-only to the public, `contact` public with rate limit and honeypot. Hiding UI is never the guard.
- Upsert status and audit action come from the transaction-time `before` row, never from a client `id`: `created = !before`, 201 vs 200, `CREATE` vs `UPDATE`.
- Backend never imports React; frontend never imports Prisma or backend runtime code; no raw Prisma objects in API responses. Dates in DTOs are ISO strings.
- Web pages: mobile-first ≥360px, keyboard accessible, loading/empty/error-with-retry states, existing blue/brutalist tokens from `diu-sec-web/docs/design-system.md`, reduced-motion safe, no new component library.
- Uploads stay JSON base64 under `diu-sec-api/uploads`; images ≤5 MB. Only newly written URLs are removed on failure; omitted upload fields preserve stored URLs.
- Verify with API `pnpm test && pnpm lint && pnpm typecheck && pnpm build`; web `pnpm test && pnpm lint && pnpm typecheck && pnpm build && pnpm e2e`, sourcing `AUTH_SECRET` from `../diu-sec-api/.env` without printing it.
- After editing contracts, run `pnpm prepare` in `diu-sec-api` so both repos see emitted declarations; never stage `dist` or `.env`.

## Review Focus

1. A-11 RBAC denial — Tasks 2/4/6 assert WING_LEAD cannot write sponsors or gallery, PUBLICATION_EDITOR cannot write resources or sponsors, and allowed roles succeed with no mutation on denial.
2. Public contact abuse — Task 8 asserts a filled honeypot returns `{ sent: true }` with no DB/audit/rate-limit call, 30th request in a window returns 429, and a real message is validated, stored and audited.
3. Upload safety and partial edits — Tasks 4/6 assert a newly written logo/cover/photo is removed when the DB write fails and an omitted upload keeps the stored URL.
4. Audit/status integrity — Tasks 2/4/6 assert a bogus id creates a row with 201, `CREATE`, `before: null`, populated `after`, while an edit returns 200 with `UPDATE` and both snapshots.
5. Filter and ordering semantics — Tasks 2/4/6/8 assert resource type, sponsor order, gallery category and photo order, FAQ order; Tasks 3/5/7 assert matching web chip filters and empty states.

---

### Task 1: Supporting DTOs in contracts

**Files:**
- Modify: `diu-sec-api/src/packages/contracts/src/dto.ts`
- Test: `diu-sec-api/tests/support-dtos.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `ResourceDto`, `ResourcePageDto`, `SponsorDto`, `SponsorPageDto`, `GalleryPhotoDto`, `GalleryAlbumDto`, `GalleryPageDto`, `FaqDto`, `FaqPageDto` exported from `@diu-sec/contracts` via `dto`; payload wrappers are `{ resources }`, `{ sponsors }`, `{ albums }`, `{ faqs }`. Admin reads reuse the same wrappers.

- [ ] **Step 1: Write a failing structural test** in `tests/support-dtos.test.ts`: read `src/packages/contracts/src/dto.ts` and assert it declares all nine interfaces above; assert `ResourceDto.url` and `SponsorDto.websiteUrl` are `string`/`string | null`, all dates are `string`, `GalleryAlbumDto.photos` is `GalleryPhotoDto[]`, and no `Prisma` import exists in the file.
- [ ] **Step 2: Run `pnpm test tests/support-dtos.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** the nine interfaces with the exact fields from the spec: `ResourceDto` (id/type/title/url/tags/createdAt), `SponsorDto` (id/kind/name/logoUrl/websiteUrl/tier/bio/order/createdAt), `GalleryPhotoDto` (id/albumId/url/caption/order), `GalleryAlbumDto` (id/title/category/coverUrl/photos/createdAt), `FaqDto` (id/question/answer/order — the Prisma model has no `createdAt`), and the four page wrappers. No new validators.
- [ ] **Step 4: Run `pnpm test tests/support-dtos.test.ts`; expect PASS.** Run `pnpm prepare`, then API and web `pnpm typecheck`; expect PASS.
- [ ] **Step 5: Stage only** these two files; do not commit.

### Task 2: API resources (module 11 + A-11)

**Files:**
- Create: `diu-sec-api/src/features/resources/{router.ts,queries.ts,service.ts}`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/resources.test.ts`

**Interfaces:**
- Consumes: `resourceSchema`, `resourceFilterSchema`, `requireUser`, `requireModule`, `writeAudit`, `dto.ResourceDto`; mock Prisma/db/session pattern from `tests/notices.test.ts`.
- Produces: `resourcesRouter` at `/api/resources` (`GET /?type=`), `adminResourcesRouter` at `/api/admin/resources` (`GET /`, `POST /`); `getResourcesPage(type?: string): Promise<dto.ResourcePageDto>`, `getAdminResources(): Promise<dto.ResourcePageDto>`, `upsertResource(input: unknown, actorId: string, db?: PrismaClient): Promise<{ saved: dto.ResourceDto; created: boolean }>`, and `toResource(row)`.

- [ ] **Step 1: Write failing tests** with mocked Prisma: public list returns newest first and `?type=GITHUB_REPO` filters; invalid/missing type returns all; admin list returns all; POST without `id` returns 201 + `CREATE` audit with `before: null`; POST with an unknown id also returns 201 + `CREATE`; POST with a known id returns 200 + `UPDATE` with both snapshots; invalid URL/tags return 400 with no write; unauthenticated POST is 401; WING_LEAD POST succeeds; PUBLICATION_EDITOR GET/POST are 403 with no write or audit.
- [ ] **Step 2: Run `pnpm test tests/resources.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** `queries.ts` (DTO mapper and both reads), `service.ts` (serializable `findUnique` + upsert + `writeAudit`, returning `{ saved, created }`), and `router.ts` using `requireModule(actor, "resources", ...)`; mount both routers in `app.ts`. No upload fields.
- [ ] **Step 4: Run `pnpm test tests/resources.test.ts`; expect PASS.** Then run API gates; expect PASS.
- [ ] **Step 5: Stage only.**

### Task 3: Web resources pages (module 11 + A-11)

**Files:**
- Create: `diu-sec-web/src/features/resources/{ResourcesPage.tsx,AdminResourcesPage.tsx}`
- Modify: `diu-sec-web/src/app/router.tsx`, `diu-sec-web/src/shared/shell/{PublicShell.tsx,AdminShell.tsx}`, `diu-sec-web/tests/shells.test.ts`
- Test: `diu-sec-web/tests/resources-view.test.ts`

**Interfaces:**
- Consumes: `dto.ResourceDto` from `src/shared/contracts.ts`; `apiGet`, `apiPost`, `ApiError`, `useSession`; existing route/shell patterns from `ProjectsPage.tsx`.
- Produces: `/resources` and `/admin/resources` routes; public nav link to `/resources` and admin nav link to `/admin/resources`; exported `resourcesUrl`, `ResourceTypeFilter`, `ResourceList`, `resourcesMessageFor`, `AdminResourceForm`, `canWriteResources`.

- [ ] **Step 1: Write failing view tests** using `renderToStaticMarkup`: `resourcesUrl("ROADMAP")` builds the query and empty input builds `/api/resources`; `ResourceTypeFilter` marks the selected chip `aria-pressed="true"`; `ResourceList` renders empty state, type pill, tags, and an external link with `rel="noreferrer"`; loading/error exports match the notices pattern; `AdminResourceForm` exposes `type`, `title`, `url`, `tags` and hidden `id`; `canWriteResources` denies PUBLICATION_EDITOR. Extend `shells.test.ts` with the two new links.
- [ ] **Step 2: Run `pnpm test tests/resources-view.test.ts tests/shells.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** both pages with pure exported view subcomponents, `useEffect` fetch state, native forms converting tags textarea lines to an array, and role-gated presentation. Register both routes inside the existing shells; add both nav links.
- [ ] **Step 4: Run focused tests, then web gates; expect PASS.**
- [ ] **Step 5: Stage only.**

### Task 4: API partners (module 12 + A-11)

**Files:**
- Create: `diu-sec-api/src/features/partners/{router.ts,queries.ts,service.ts}`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/partners.test.ts`

**Interfaces:**
- Consumes: `sponsorSchema`, `saveImageUpload`, `removeUpload`, `requireUser`, `requireModule`, `writeAudit`, `dto.SponsorDto`.
- Produces: `partnersRouter` at `/api/partners` (`GET /`) and `adminSponsorsRouter` at `/api/admin/sponsors` (`GET /`, `POST /`); `getSponsorsPage()`, `getAdminSponsors()`, `upsertSponsor(input: unknown, actorId: string, db?: PrismaClient): Promise<{ saved: dto.SponsorDto; created: boolean }>`, `toSponsor(row)`.

- [ ] **Step 1: Write failing tests** with mocked Prisma and upload helpers: public/admin list orders by `order` then name; base64 `logo` is saved before the write and only its URL is removed when the upsert throws; an edit without `logo` keeps the stored URL; bogus id yields 201 + `CREATE` with `before: null`; known id yields 200 + `UPDATE` with both snapshots; invalid `kind`/website yields 400 with no write or upload; unauthenticated POST is 401; WING_LEAD and PUBLICATION_EDITOR GET/POST are 403.
- [ ] **Step 2: Run `pnpm test tests/partners.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** queries, service and router; the router resolves base64 `logo` via `saveImageUpload(dataUrl, "sponsor-logo")`, records the URL in `uploaded`, and removes it on any failure; mount both routers in `app.ts`.
- [ ] **Step 4: Run `pnpm test tests/partners.test.ts`; expect PASS.** Then run API gates; expect PASS.
- [ ] **Step 5: Stage only.**

### Task 5: Web partners pages (module 12 + A-11)

**Files:**
- Create: `diu-sec-web/src/features/partners/{PartnersPage.tsx,AdminSponsorsPage.tsx}`
- Modify: `diu-sec-web/src/app/router.tsx`, `diu-sec-web/src/shared/shell/{PublicShell.tsx,AdminShell.tsx}`, `diu-sec-web/tests/shells.test.ts`
- Test: `diu-sec-web/tests/partners-view.test.ts`

**Interfaces:**
- Consumes: `dto.SponsorDto` and `SPONSOR_KINDS` from `src/shared/contracts.ts`; `apiGet`, `apiPost`, `useSession`.
- Produces: `/partners` and `/admin/sponsors` routes; nav links; exported `SponsorList`, `partnersMessageFor`, `AdminSponsorForm`, `canWriteSponsors`.

- [ ] **Step 1: Write failing view tests**: `SponsorList([])` renders the empty state; grouped rendering emits headings for PARTNER/SPONSOR/FACULTY_ADVISOR, a logo `<img>` when present, an initial fallback when absent, and safe external links; loading/error states match the notices pattern; `AdminSponsorForm` exposes `kind`, `name`, `logo`, `websiteUrl`, `tier`, `bio`, `order` and hidden `id`; `canWriteSponsors` denies WING_LEAD and PUBLICATION_EDITOR. Extend `shells.test.ts` with `/partners` and `/admin/sponsors`.
- [ ] **Step 2: Run `pnpm test tests/partners-view.test.ts tests/shells.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** both pages with native forms, file-to-base64 conversion for `logo`, fetch state and role-gated controls; register routes and nav links.
- [ ] **Step 4: Run focused tests, then web gates; expect PASS.**
- [ ] **Step 5: Stage only.**

### Task 6: API gallery (module 13 + A-11)

**Files:**
- Create: `diu-sec-api/src/features/gallery/{router.ts,queries.ts,service.ts}`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/gallery.test.ts`

**Interfaces:**
- Consumes: `galleryAlbumSchema`, `galleryPhotoSchema`, `galleryFilterSchema`, `saveImageUpload`, `removeUpload`, `requireUser`, `requireModule`, `writeAudit`, `dto.GalleryAlbumDto`.
- Produces: `galleryRouter` at `/api/gallery` (`GET /?category=`), `adminGalleryRouter` at `/api/admin/gallery` (`GET /`, `POST /`, `POST /photos`); `getGalleryPage(category?: string)`, `getAdminGallery()`, `upsertAlbum(input, actorId, db?)`, `addPhoto(input, actorId, db?)` returning `{ saved, created }`, and `toAlbum(row, photos)`.

- [ ] **Step 1: Write failing tests** with mocked Prisma: public list filters by category and includes photos ordered by `order`; invalid category returns all; admin list includes all albums and photos; album create/update audits with `CREATE`/`UPDATE` from `before` and returns 201/200; bogus album id creates with 201 + `CREATE`; `POST /photos` requires a base64 `photo`, creates a photo audited as `CREATE`, and rejects a missing album with 400; a failing DB write removes only the newly saved cover/photo; an edit without `cover` keeps the stored URL; unauthenticated writes are 401; WING_LEAD writes are 403; PUBLICATION_EDITOR album/photo writes succeed.
- [ ] **Step 2: Run `pnpm test tests/gallery.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** queries, service and router. Resolve `cover` via `saveImageUpload(dataUrl, "album-cover")` and `photo` via `saveImageUpload(dataUrl, "gallery-photo")` in the router, cleaning only new URLs on failure; mount both routers in `app.ts`. No photo update/delete route.
- [ ] **Step 4: Run `pnpm test tests/gallery.test.ts`; expect PASS.** Then run API gates; expect PASS.
- [ ] **Step 5: Stage only.**

### Task 7: Web gallery pages and lightbox (module 13 + A-11)

**Files:**
- Create: `diu-sec-web/src/features/gallery/{GalleryPage.tsx,GalleryLightbox.tsx,AdminGalleryPage.tsx}`
- Modify: `diu-sec-web/src/app/router.tsx`, `diu-sec-web/src/shared/shell/{PublicShell.tsx,AdminShell.tsx}`, `diu-sec-web/tests/shells.test.ts`
- Test: `diu-sec-web/tests/gallery-view.test.ts`

**Interfaces:**
- Consumes: `dto.GalleryAlbumDto`, `ALBUM_CATEGORIES` from `src/shared/contracts.ts`; `apiGet`, `apiPost`, `useSession`.
- Produces: `/gallery` and `/admin/gallery` routes; nav links; exported `galleryUrl`, `AlbumCategoryFilter`, `AlbumList`, `GalleryLightbox`, `galleryMessageFor`, `AdminAlbumForm`, `PhotoForm`, `canWriteGallery`.

- [ ] **Step 1: Write failing view tests**: `galleryUrl` builds the category query; category chips use `aria-pressed`; `AlbumList` renders an empty state, category/cover/photo-count, and a placeholder for an album without photos; `GalleryLightbox` renders a dialog labelled with the album title, Close/Previous/Next controls, and photo alt text from captions; loading/error states match notices; admin forms expose `title`, `category`, `cover`, `albumId`, `photo`, `caption`, `order` and hidden `id`; `canWriteGallery` denies WING_LEAD. Extend `shells.test.ts` with `/gallery` and `/admin/gallery`.
- [ ] **Step 2: Run `pnpm test tests/gallery-view.test.ts tests/shells.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** both pages and the lightbox using native `<dialog>` with `showModal()`, focus to Close on open and back to the trigger on close, and ArrowLeft/ArrowRight navigation. Convert file inputs to base64; register routes and nav links.
- [ ] **Step 4: Run focused tests, then web gates; expect PASS.**
- [ ] **Step 5: Stage only.**

### Task 8: API FAQ and contact (module 14)

**Files:**
- Create: `diu-sec-api/src/features/faq/{router.ts,queries.ts}`, `diu-sec-api/src/features/contact/{router.ts,service.ts}`
- Modify: `diu-sec-api/src/app.ts`, `diu-sec-api/src/features/members/service.ts`
- Test: `diu-sec-api/tests/faq-contact.test.ts`

**Interfaces:**
- Consumes: `contactSchema`, `isBot`, `HONEYPOT_FIELD`, `rateLimited`, `clientIp`, `writeAudit`, `dto.FaqDto`; `TOO_MANY` becomes an exported constant in `src/features/members/service.ts`.
- Produces: `faqRouter` at `/api/faq` (`GET /`) returning `{ faqs }`; `contactRouter` at `/api/contact` (`POST /`) returning `{ sent: true }`; `getFaqs(): Promise<dto.FaqPageDto>`; `submitContact(input: unknown, ip: string, db?: PrismaClient): Promise<{ sent: true }>`.

- [ ] **Step 1: Write failing tests** with mocked Prisma and rate-limit helper: FAQ list is ordered by `order` with ISO dates and no admin route exists; a filled `website` field returns `{ sent: true }` with no `rateLimited`, `contactMessage.create` or audit call; `rateLimited` true returns 429 with the existing `TOO_MANY` message; missing/short fields return 400 with no write; a valid message is stored as `ContactMessage` with `actorId: null`, `CREATE` audit and `before: null`; `HONEYPOT_FIELD` is the single source for the field name.
- [ ] **Step 2: Run `pnpm test tests/faq-contact.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** FAQ read query/router and contact service/router in the order honeypot → rate limit → Zod → transaction + `writeAudit`; change `const TOO_MANY` in `members/service.ts` to `export const TOO_MANY` and import it from the contact service instead of duplicating the message; mount both routers in `app.ts`. No admin inbox or delete route.
- [ ] **Step 4: Run `pnpm test tests/faq-contact.test.ts`; expect PASS.** Then run API gates; expect PASS.
- [ ] **Step 5: Stage only.**

### Task 9: Web FAQ and contact pages (module 14)

**Files:**
- Create: `diu-sec-web/src/features/faq/FaqPage.tsx`, `diu-sec-web/src/features/contact/{ContactPage.tsx,ContactForm.tsx}`
- Modify: `diu-sec-web/src/app/router.tsx`, `diu-sec-web/src/shared/shell/{PublicShell.tsx,AdminShell.tsx}`, `diu-sec-web/tests/shells.test.ts`
- Test: `diu-sec-web/tests/faq-contact-view.test.ts`

**Interfaces:**
- Consumes: `dto.FaqDto` from `src/shared/contracts.ts`; `apiGet`, `apiPost`, `ApiError`.
- Produces: `/faq` and `/contact` routes; public nav links; exported `FaqList`, `faqMessageFor`, `ContactForm`, `contactPayload`, `contactMessageFor`. The form's hidden field is named `website`, matching the API's `HONEYPOT_FIELD`; no contract export is added.

- [ ] **Step 1: Write failing view tests**: `FaqList([])` shows the empty state and populated rows render `<details>/<summary>` questions and answers; loading/error states match notices; `contactPayload` includes `name`, `email`, `message` and the hidden honeypot key set to `""`; `ContactForm` disables the submit button while pending and shows the API error message. Extend `shells.test.ts` with `/faq` and `/contact` (public nav now links all 14 public modules).
- [ ] **Step 2: Run `pnpm test tests/faq-contact-view.test.ts tests/shells.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** both pages with pure exported views, fetch/post state, and the hidden honeypot field; register routes and public nav links.
- [ ] **Step 4: Run focused tests, then web gates; expect PASS.**
- [ ] **Step 5: Stage only.**

### Task 10: Demo seed, supporting e2e and final verification

**Files:**
- Modify: `diu-sec-api/prisma/seed.ts`, `diu-sec-api/tests/seed.test.ts`, `docs/DECISIONS.md`
- Create: `diu-sec-web/e2e/supporting-modules.spec.ts`
- Test: `diu-sec-api/tests/seed.test.ts`, `diu-sec-web/e2e/supporting-modules.spec.ts`

**Interfaces:**
- Consumes: seed helpers `runSeed(prisma, env)`, `savePdf`, local `uploads/` directory; Playwright `SESSION_COOKIE`/`signSessionCookie` helper from `e2e/helpers.ts`.
- Produces: demo-only seeded resources, sponsors, gallery albums/photos and FAQs; one e2e smoke test with a throwaway album/photo and contact message.

- [ ] **Step 1: Write failing seed tests**: extend `mockPrisma` with `resource`, `sponsor`, `galleryAlbum`, `galleryPhoto` and `faq` models; default/bootstrap-only seed calls none of them; `SEED_DEMO=true` creates at least one resource per `RESOURCE_TYPES`, one sponsor per `SPONSOR_KINDS`, two albums with photos and at least four FAQs; every new upsert uses `update: {}` with a fixed id; placeholder image URLs start with `/uploads/`.
- [ ] **Step 2: Run `pnpm test tests/seed.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** the demo-only seed block with fixed ids and generated SVG placeholders written to `uploads/` (no external image host, no production data); do not change bootstrap behavior.
- [ ] **Step 4: Run `pnpm test tests/seed.test.ts`; expect PASS.** Write `e2e/supporting-modules.spec.ts`: sign the seeded admin cookie, create one throwaway album and photo via `POST /api/admin/gallery` and `POST /api/admin/gallery/photos` with a small base64 PNG, then visit `/resources`, `/partners`, `/gallery`, `/faq`, `/contact`, assert each heading and no error state, find the throwaway album by title, open its dialog, press ArrowRight and Escape, and submit one contact message with a unique email. Leave the throwaway rows (no delete route); assert no global row counts and never mutate seeded rows.
- [ ] **Step 5: Run full verification** — API `pnpm test && pnpm lint && pnpm typecheck && pnpm build`; web `pnpm test && pnpm lint && pnpm typecheck && pnpm build && CI=1 pnpm e2e` with `AUTH_SECRET` sourced from `../diu-sec-api/.env` without printing it; expect PASS.
- [ ] **Step 6: Append the five Step 5 decisions** from the spec to `docs/DECISIONS.md` as rows 119–123, dated 2026-11-28.
- [ ] **Step 7: Stage only.** Then run the whole-branch review and a fresh final verification before handoff; no commits.
