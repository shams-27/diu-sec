# Step 3 — committee, wings, events, certificates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add public modules 02/03/05/09 and admin modules A-03/A-04/A-05/A-06 to the React + Express rewrite with full API/web parity.

**Architecture:** API first, then web, one feature per SDD task. Routers call shared Zod schemas from `@diu-sec/contracts`, `requireUser` + `assertCan` on every admin route, and return typed DTOs; web pages consume only `apiGet`/`apiPost` and re-exported contract types.

**Tech Stack:** Express 5, Prisma 6, PostgreSQL, Zod 3, pdf-lib, qrcode; React 19, React Router 7, Vite 8, Tailwind 4, `html5-qrcode` (dynamic import, logged).

**Spec:** `docs/superpowers/specs/2026-11-28-step3-committee-wings-events-certs.md`

## Global Constraints

- No commits, pushes, remotes or worktrees in either repo; stage files only. Current ruling is uncommitted work until parity.
- Single validator/regex source: `diu-sec-api/src/packages/contracts/src/validators.ts`. No duplicate ID/email/cert/GitHub/review schemas in either repo.
- Every mutation: authenticate (`requireUser`) → authorize (`requireModule`/`assertCan`) → Zod validate → write (transaction when multi-step) → `writeAudit()`. AuditLog is append-only.
- RBAC matrix from `src/shared/rbac.ts`: wing leads get `own_write` for wings/events/certificates and `none` for committee; hide UI is never the guard.
- Backend never imports React; frontend never imports Prisma or backend runtime code; no raw Prisma objects in API responses.
- Web pages: mobile-first ≥360px, keyboard accessible, loading/empty/error states, design tokens from `diu-sec-web/docs/design-system.md`, reduced-motion opt-out, no new component library.
- Only new dependency this phase: `html5-qrcode` in web (log reason in `docs/DECISIONS.md`). No Recharts, multer, TanStack Query.
- Verify with API `pnpm test && pnpm lint && pnpm typecheck && pnpm build`; web `pnpm test && pnpm lint && pnpm typecheck && pnpm build && pnpm e2e`, sourcing `AUTH_SECRET` from `../diu-sec-api/.env` without printing it.

## Review Focus

1. Wing lead cross-wing writes — tests in Tasks 2/4/6/8 assert 403 and no DB write for another wing's committee/wing/event/certificate.
2. Overbooking and duplicate registration under concurrent calls — Task 6 asserts serializable increment guard, duplicate `(eventId,email)` 409 and P2034 retry message.
3. Wrong-event or reused QR token at check-in — Task 6 asserts 400/409 and `checkedInAt` unchanged.
4. Certificate duplicates, revoked status and PDF integrity — Task 8 asserts duplicate rejection, PDF bytes + QR URL, and instant REVOKED verify result.
5. Unsafe uploads and past/draft registration — Task 1 rejects bad MIME/oversize/traversal; Task 6 rejects registration for non-PUBLISHED and past events.

---

### Task 1: Shared DTOs and upload storage

**Files:**
- Modify: `diu-sec-api/src/packages/contracts/src/dto.ts`
- Create: `diu-sec-api/src/shared/storage.ts`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/storage.test.ts`

**Interfaces:**
- Consumes: `IMAGE_MIME`, `MAX_IMAGE_BYTES` from contracts; `HttpError`, `asyncRoute` from `src/shared/errors.ts`.
- Produces: `saveImageUpload(dataUrl: string, prefix: string): Promise<string>` returning `/uploads/<prefix>-<random>.<ext>`; static `/uploads` mount; DTO types `SessionDto`, `CommitteeMemberDto`, `CommitteeDto`, `RosterDto`, `WingDetailDto`, `WingsPageDto`, `EventDto`, `EventsPageDto`, `RegistrationDto`, `RegistrationResultDto`, `VerifyDto`, `CertificateAdminDto` added to `@diu-sec/contracts`.

- [ ] **Step 1: Write failing tests** in `tests/storage.test.ts`: `saveImageUpload` accepts a small base64 PNG → path matches `/uploads/<prefix>-*.png` and file exists; rejects an unlisted MIME, >5 MB payload, `../` in prefix and non-base64 input with `HttpError` (400/415); file is written under the `uploads` directory only. Add a structural assertion that `dto.ts` exports the twelve DTO names above.
- [ ] **Step 2: Run `pnpm test tests/storage.test.ts`; expect FAIL** (module/DTO missing).
- [ ] **Step 3: Implement** `saveImageUpload` with `Buffer.from(base64, "base64")`, MIME allowlist and size check from contracts, `randomBytes` filename, `mkdir`/`writeFile` under `uploads/`; add `app.use("/uploads", express.static(uploadsDir))`; add the DTO interfaces to contracts with ISO-string dates and no Prisma types.
- [ ] **Step 4: Run `pnpm test tests/storage.test.ts`; expect PASS.**
- [ ] **Step 5: Stage only** (`git add` the four files); do not commit.

### Task 2: API committee sessions and members (A-03 + module 02)

**Files:**
- Create: `diu-sec-api/src/features/committee/{router.ts,queries.ts,service.ts}`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/committee.test.ts`

**Interfaces:**
- Consumes: `sessionCreateSchema`, `sessionActionSchema`, `committeeMemberSchema`, `committeeDeleteSchema`, `committeeReorderSchema`, `sessionFilterSchema`, `saveImageUpload`, `requireUser`, `requireModule`, `writeAudit`.
- Produces: `committeeRouter` mounted at `/api/committee` and `adminCommitteeRouter` at `/api/admin/committee`; `getCommittee(year?: number): Promise<CommitteeDto>`; `createSession(input, actor)`, `actOnSession(input, actor)`, `saveCommitteeMember(input, actor)`, `deleteCommitteeMember(id, actor)`, `reorderCommittee(input, actor)`, `uploadPortrait(dataUrl, actor)`.

- [ ] **Step 1: Write failing tests** in `tests/committee.test.ts` with mocked Prisma: year filter returns only that session's members ordered by `order`; create/update/delete/reorder/archive/portrait each write an audit row; a WING_LEAD and a PUBLICATION_EDITOR get 403 from every admin handler; reorder replaces all `order` values in one transaction; `socialLinks` strings must be http(s) (schema rejects `javascript:`).
- [ ] **Step 2: Run `pnpm test tests/committee.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** `queries.ts` (joined read ordered by session/members), `service.ts` (Zod parse, Prisma writes, `saveImageUpload` for portrait, `writeAudit` inside the transaction where multiple rows change) and `router.ts` (`requireUser` → `requireModule(actor, "committee", "read"|"write")` → service call → DTO response). Mount both routers in `app.ts`.
- [ ] **Step 4: Run `pnpm test tests/committee.test.ts`; expect PASS.**
- [ ] **Step 5: Stage only.**

### Task 3: Web committee pages (module 02 + A-03)

**Files:**
- Create: `diu-sec-web/src/features/committee/{CommitteePage.tsx,AdminCommitteePage.tsx}`
- Modify: `diu-sec-web/src/app/router.tsx`
- Test: `diu-sec-web/tests/committee-view.test.ts`

**Interfaces:**
- Consumes: `CommitteeDto`, `SessionDto`, `CommitteeMemberDto` from `src/shared/contracts.ts`; `apiGet`, `apiPost`, `ApiError`, `useSession`.
- Produces: `/committee` and `/admin/committee` routes inside the existing shells.

- [ ] **Step 1: Write failing view tests** with `renderToStaticMarkup`: year filter marks the selected year, empty payload renders an empty message, fetch rejection renders error + retry text, cards show title/batch/social link href, admin form exposes fields `year`, `label`, `name`, `title`, `photoUrl` and a reorder control.
- [ ] **Step 2: Run `pnpm test tests/committee-view.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** both pages: pure view subcomponents exported for tests, `useEffect` fetch with loading/error state, native `<form>` + `apiPost`, year `<select>`, file input converted to base64 for `POST /api/admin/committee/photo`, reorder via up/down buttons posting the id list. Keep all admin actions behind the API's RBAC; gate write controls on `session.user.role` for presentation only.
- [ ] **Step 4: Run `pnpm test tests/committee-view.test.ts`; expect PASS.**
- [ ] **Step 5: Stage only.**

### Task 4: API wings detail, rosters and admin controls (A-04 + module 03)

**Files:**
- Modify: `diu-sec-api/src/features/wings/router.ts`
- Create: `diu-sec-api/src/features/wings/{queries.ts,service.ts}`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/wings-admin.test.ts`

**Interfaces:**
- Consumes: `wingUpdateSchema`, `wingRosterSchema`, `WingDetailDto`, `WingsPageDto`, `requireUser`, `requireModule`, `writeAudit`.
- Produces: `GET /api/wings` (unchanged option shape) plus `GET /api/wings/:slug`, `adminWingsRouter` at `/api/admin/wings`; `getWingBySlug(slug)`, `updateWing(input, actor)`, `updateRoster(input, actor)`.

- [ ] **Step 1: Write failing tests**: public detail groups rosters into LEAD/CORE/MEMBER and includes responsibilities + syllabusUrl; update writes audit and assigns the LEAD wing member; ADD/UPDATE/REMOVE roster all audited; a WING_LEAD succeeds for their own wing and gets 403 for another wing; nonexistent slug yields 404.
- [ ] **Step 2: Run `pnpm test tests/wings-admin.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** queries and service, then extend `wingsRouter` with the detail route and add `adminWingsRouter`; use `requireModule(actor, "wings", "write", wingId)` for own-wing scoping; mount in `app.ts`.
- [ ] **Step 4: Run `pnpm test tests/wings-admin.test.ts`; expect PASS.**
- [ ] **Step 5: Stage only.**

### Task 5: Web wings pages (module 03 + A-04)

**Files:**
- Create: `diu-sec-web/src/features/wings/{WingsPage.tsx,WingDetailPage.tsx,AdminWingsPage.tsx}`
- Modify: `diu-sec-web/src/app/router.tsx`
- Test: `diu-sec-web/tests/wings-view.test.ts`

**Interfaces:**
- Consumes: `WingDetailDto`, `WingsPageDto`, `WingOptionDto`, `apiGet`, `apiPost`, `ApiError`, `useSession`.
- Produces: `/wings`, `/wings/:slug`, `/admin/wings` routes.

- [ ] **Step 1: Write failing view tests**: list shows five seeded wings; detail renders lead/core/member headings only when non-empty and links syllabus only when present; empty/loading/error states; admin roster form exposes `memberId`, `role`, `decision` controls and hides write controls for a wing lead whose `wingId` differs from the wing.
- [ ] **Step 2: Run `pnpm test tests/wings-view.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** pages with shared bar/card layout from the design system, fetch/refresh hooks, native forms and role-gated presentation.
- [ ] **Step 4: Run `pnpm test tests/wings-view.test.ts`; expect PASS.**
- [ ] **Step 5: Stage only.**

### Task 6: API events, registration and QR check-in (A-05 + module 05)

**Files:**
- Create: `diu-sec-api/src/features/events/{router.ts,queries.ts,service.ts,qr.ts}`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/events.test.ts`

**Interfaces:**
- Consumes: `eventSchema`, `eventActionSchema`, `eventFilterSchema`, `registrationSchema`, `checkInSchema`, `slugify`, `utcDateTimeSchema`, `rateLimited`, `clientIp`, `writeAudit`, `requireUser`, `requireModule`.
- Produces: `eventsRouter` at `/api/events`, `adminEventsRouter` at `/api/admin/events`; `getEvents(tab?)`, `getEventBySlug(slug)`, `registerForEvent(slug, input, ip)`, `checkIn(eventId, input, actor)`, `saveEvent(input, actor)`, `actOnEvent(input, actor)`.

- [ ] **Step 1: Write failing tests** with mocked Prisma and `qrcode`: upcoming/past filter; PUBLISHED + future event registration increments `seatsTaken` in a serializable transaction, returns unique `qrToken` and a QR data URL, and audits; full event, past event, DRAFT event and duplicate email yield 409/400 with no increment; P2034 maps to the retry message; rate limit 429; check-in sets `checkedInAt` once, rejects a token from another event and a second check-in; WING_LEAD writes own wing only and gets 403 on another wing; edit keeps the existing slug.
- [ ] **Step 2: Run `pnpm test tests/events.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** `qr.ts` (random token + `qrcode.toDataURL`), `queries.ts`, `service.ts` (transaction with `updateMany` guard on `seatsTaken < capacity` and rollback on zero count, then registration create + audit), `router.ts` (public read/register with `rateLimited("registration", clientIp(req))`, admin routes with `requireModule(actor, "events", ...)`), and mount both routers.
- [ ] **Step 4: Run `pnpm test tests/events.test.ts`; expect PASS.**
- [ ] **Step 5: Stage only.**

### Task 7: Web events and QR check-in (module 05 + A-05)

**Files:**
- Create: `diu-sec-web/src/features/events/{EventsPage.tsx,EventDetailPage.tsx,AdminEventsPage.tsx,AdminCheckInPage.tsx,QrScanner.tsx}`
- Modify: `diu-sec-web/src/app/router.tsx`, `diu-sec-web/package.json`, `docs/DECISIONS.md`
- Test: `diu-sec-web/tests/events-view.test.ts`

**Interfaces:**
- Consumes: `EventDto`, `EventsPageDto`, `RegistrationResultDto`, `RegistrationDto`, `apiGet`, `apiPost`, `ApiError`, `useSession`.
- Produces: `/events`, `/events/:slug`, `/admin/events`, `/admin/events/:id/checkin` routes; `QrScanner` exposing `onScan(token: string)` via dynamic import of `html5-qrcode`.

- [ ] **Step 1: Write failing view tests**: upcoming/past tabs filter client-side; detail exposes a native `<dialog>` syllabus; seat counter renders `capacity - seatsTaken`; registration form shows returned QR image and error text on 409; check-in page has a manual token input and posts `{eventId, qrToken}`; admin form fields `type`, `title`, `description`, `startsAt`, `capacity`, `status`.
- [ ] **Step 2: Run `pnpm test tests/events-view.test.ts`; expect FAIL.**
- [ ] **Step 3: Install `html5-qrcode`** in web and append a `DECISIONS.md` row explaining the camera scanner with manual fallback. Implement pages with loading/empty/error states, `apiGet`/`apiPost`, and a dynamically imported `QrScanner` whose scanner errors fall back to the manual token field.
- [ ] **Step 4: Run `pnpm test tests/events-view.test.ts`; expect PASS.**
- [ ] **Step 5: Stage only.**

### Task 8: API certificates, PDF, public verify and revoke (A-06 + module 09)

**Files:**
- Create: `diu-sec-api/src/features/certificates/{router.ts,queries.ts,service.ts,pdf.ts}`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/certificates.test.ts`

**Interfaces:**
- Consumes: `certIssueSchema`, `certRevokeSchema`, `certIdSchema`, `parseCertificateRecipients`, `generateCertId`, `writeAudit`, `requireUser`, `requireModule`, `saveImageUpload`-style local file writer (add `savePdf` in `src/shared/storage.ts`), `PUBLIC_SITE_URL`.
- Produces: `certificatesRouter` at `/api/certificates` (detail + PDF), `verifyRouter` at `/api/verify`, `adminCertificatesRouter` at `/api/admin/certificates`; `issueCertificates(input, actor)`, `revokeCertificate(input, actor)`, `verifyCertificate(certId)`, `renderCertificatePdf(cert)`.

- [ ] **Step 1: Write failing tests**: valid ID returns VALID DTO with pdfUrl; unknown ID returns NOT_FOUND; revoked ID returns REVOKED; malformed ID returns 400; PDF endpoint streams bytes containing `%PDF` and the QR target `${PUBLIC_SITE_URL}/verify/<certId>`; issue parses ≤50 recipients, rejects bad lines/duplicates, retries on ID collision, audits once per certificate, and stores PDF; WING_LEAD can issue for own-wing event, gets 403 for another wing and for event-less issuance; revoke audits and changes verify result immediately.
- [ ] **Step 2: Run `pnpm test tests/certificates.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** `pdf.ts` (pdf-lib + qrcode embedded image, Latin-1 validated names), `queries.ts`, `service.ts` (transaction with unique-index backstop and 5 collision retries; PDFs rendered before the transaction and removed on conflict), `router.ts` (public GET + authenticated admin routes), `savePdf` in storage, and mount routers.
- [ ] **Step 4: Run `pnpm test tests/certificates.test.ts`; expect PASS.**
- [ ] **Step 5: Stage only.**

### Task 9: Web verify and certificate admin (module 09 + A-06)

**Files:**
- Create: `diu-sec-web/src/features/certificates/{VerifyPage.tsx,VerifyDetailPage.tsx,AdminCertificatesPage.tsx}`
- Modify: `diu-sec-web/src/app/router.tsx`
- Test: `diu-sec-web/tests/certificates-view.test.ts`

**Interfaces:**
- Consumes: `VerifyDto`, `CertificateAdminDto`, `certIdSchema`, `apiGet`, `apiPost`, `ApiError`, `useSession`.
- Produces: `/verify`, `/verify/:certId`, `/admin/certificates` routes; lookup GET form redirects valid-format IDs to the detail route.

- [ ] **Step 1: Write failing view tests**: lookup rejects a malformed ID client-side without a request; detail renders VALID/REVOKED/NOT_FOUND with PDF link only when present; admin form posts `{eventId, type, recipients}` and shows per-recipient errors; revoke button posts reason and refreshes status; role-gating hides revoke for WING_LEAD on event-less credentials.
- [ ] **Step 2: Run `pnpm test tests/certificates-view.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** pages with the shared shells, skeletons/empty/error states, native forms and direct `fetch` for the binary PDF when needed.
- [ ] **Step 4: Run `pnpm test tests/certificates-view.test.ts`; expect PASS.**
- [ ] **Step 5: Stage only.**

### Task 10: Cross-repo e2e and final verification

**Files:**
- Create: `diu-sec-web/e2e/events.spec.ts`, `diu-sec-web/e2e/certificates.spec.ts`
- Modify: `diu-sec-web/e2e/helpers.ts` only if a new actor is needed
- Test: both repo suites

**Interfaces:**
- Consumes: existing `signSessionCookie` from `e2e/helpers.ts`, seeded admin (`president@diu.edu.bd`) and wing lead (`lead.web@diu.edu.bd`).

- [ ] **Step 1: Write failing e2e**: registration returns a QR and admin check-in marks attendance; a seeded VALID certificate verifies and a revoked one shows REVOKED; a wing lead is denied another wing's event/certificate admin pages.
- [ ] **Step 2: Run `pnpm e2e`; expect FAIL** (routes absent until earlier tasks land — run this task after Tasks 1–9).
- [ ] **Step 3: Implement** the specs using throwaway events/certificates created through the API so repeated runs do not consume seeded capacity; no new helpers unless a role is missing.
- [ ] **Step 4: Run** API `pnpm test && pnpm lint && pnpm typecheck && pnpm build`; web (with `AUTH_SECRET` sourced from API `.env` without printing) `pnpm test && pnpm lint && pnpm typecheck && pnpm build && pnpm e2e`. Expect all exit 0.
- [ ] **Step 5: Stage only**; hand off for whole-branch review. No commit.
