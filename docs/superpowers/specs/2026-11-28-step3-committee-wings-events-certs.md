# Step 3 design — committee, wings, events/check-in, certificates/verify

## Intent

Extend the two-repo rewrite to public modules 02, 03, 05 and 09 and admin modules A-03, A-04, A-05 and A-06. Approach chosen by the partner: **API first, then web**, one SDD plan with a task per feature and a task review after each.

This is an addendum to `2026-11-28-react-express-split-design.md`; that document remains the authority for stack, cutover and global rules.

## Scope

| Feature | Public | Admin |
|---|---|---|
| Committee | `/committee` — year/session filter, role cards, batch, social links | `/admin/committee` — sessions, CRUD, reorder, portraits, archive |
| Wings | `/wings`, `/wings/:slug` — leads, core members, responsibilities, syllabus | `/admin/wings` — edit wing, assign lead, roster CRUD, syllabus URL |
| Events | `/events`, `/events/:slug` — upcoming/past tabs, syllabus dialog, live seats, registration + QR | `/admin/events`, `/admin/events/:id/checkin` — CRUD, publish, registrations, QR scan |
| Certificates | `/verify`, `/verify/:certId` — lookup, QR landing, VALID/REVOKED/NOT FOUND, PDF download | `/admin/certificates` — bulk issue, PDF+QR, revoke |

Out of scope: magazine, projects, hall of fame, notices, resources, sponsors, gallery, FAQ/contact (Step 4/5), deployment, cutover.

## API surface (all prefixed `/api`)

Public reads: `GET /committee?year=`, `GET /wings`, `GET /wings/:slug`, `GET /events?tab=`, `GET /events/:slug`, `GET /verify?certId=`, `GET /certificates/:certId/pdf`.

Public mutations: `POST /events/:slug/registrations` (rate-limited), `POST /contact` stays Step 5.

Admin: `GET|POST /admin/committee/sessions`, `POST /admin/committee/sessions/:id` (archive/unarchive/set-current), `GET /admin/committee?sessionId=`, `POST /admin/committee` (create/update), `POST /admin/committee/:id/delete`, `POST /admin/committee/reorder`, `POST /admin/committee/photo`; `GET /admin/wings`, `POST /admin/wings/:id` (update + lead), `POST /admin/wings/:id/roster`; `GET /admin/events`, `GET /admin/events/:id`, `POST /admin/events`, `POST /admin/events/:id` (publish/archive/unarchive), `GET /admin/events/:id/registrations`, `POST /admin/events/:id/checkin`; `GET /admin/certificates`, `POST /admin/certificates/issue`, `POST /admin/certificates/:certId/revoke`.

Every admin mutation: `requireAdmin()` → `assertCan()` → shared Zod schema → Prisma (serializable where multi-step) → `writeAudit()`. Read routes use `requireAdmin()` and `can()`; wing leads are force-scoped by their `User.wingId`.

## Key calls

- **DTOs first.** Add public/admin projections to `@diu-sec/contracts/src/dto.ts`. No route returns raw Prisma rows. All needed Zod schemas already exist in `src/packages/contracts/src/validators.ts`; do not duplicate them.
- **Uploads.** Add `src/shared/storage.ts`: write base64-validated image bytes to `uploads/` (size/MIME from shared `MAX_IMAGE_BYTES`/`IMAGE_MIME`), return `/uploads/<name>`; serve the directory with `express.static`. JSON base64 instead of multipart avoids a new parser dependency. Same helper is reused by Step 4/5 media work.
- **Committee.** Year filter returns sessions plus members ordered by `order`. Reorder replaces all `order` values in one transaction; archive/unarchive/set-current audited. Portrait upload is its own audited admin action storing `photoUrl`.
- **Wings.** Public list/detail include description, responsibilities, syllabusUrl and rosters grouped by LEAD/CORE/MEMBER. Admin update sets `leadMemberId` (a `WingMember` with `LEAD`) and roster add/update/remove; wing leads may write only their own wing.
- **Events.** Slug is fixed on create; edit keeps it so public links survive. Registration checks the event is PUBLISHED and not past, then in one serializable transaction increments `seatsTaken` only while `< capacity`, creates a `Registration` with a unique `qrToken` (`randomBytes`), audits, and returns a QR data URL from `qrcode`. Duplicate `(eventId,email)` and P2034 map to clear errors. Rate limit bucket `registration` uses the existing shared Postgres counter; no honeypot (decision #49). Check-in verifies the token belongs to the event, rejects double check-in and audits.
- **Certificates.** Parse `Name, email` lines with `parseCertificateRecipients()` (≤50). Issue inside a transaction with 5 collision retries and DB unique indexes as backstop; render PDF with `pdf-lib` + embedded QR pointing at `${PUBLIC_SITE_URL}/verify/<certId>`; store PDF in `uploads/`. Latin-1 name validation already lives in contracts. Wing leads may issue only for events in their own wing; event-less issuance is limited to SUPER_ADMIN/GENERAL_SECRETARY. Revoke sets status/audits and is reflected instantly by the public verify route.
- **Verify.** GET by cert ID returns `{ status: "VALID" | "REVOKED" | "NOT_FOUND", certificate?: public DTO }`; the QR landing path `/verify/:certId` is a web route. PDF download works for both valid and revoked credentials.

## Web surface

New feature folders under `src/features/{committee,wings,events,certificates}` plus thin routes added to `src/app/router.tsx`; admin pages stay in `ProtectedRoute` + `AdminShell`. Every page: skeleton loading, empty state, error with retry, mobile-first ≥360px, keyboard-accessible native controls, blue/brutalist tokens from `docs/design-system.md`, reduced-motion opt-out. Reuse `apiGet`/`apiPost`/`ApiError`, `useSession`, and the existing `WingDistributionChart` bar pattern where useful.

Events syllabus uses a native `<dialog>`; QR check-in uses a dynamically imported camera scanner (`html5-qrcode`, already in the README stack, to be logged in `DECISIONS.md`) with a manual token fallback so check-in still works without camera permission. Registration QR is displayed and downloadable from the API data URL.

## Dependencies

- API: no new runtime dependency (`pdf-lib`, `qrcode` already installed).
- Web: `html5-qrcode` (new, logged) for the camera scanner; dynamic import keeps it out of the initial bundle.

## Testing

- API Vitest per feature: DTO mapping, RBAC denial, transaction seat/duplicate behavior, cert issuance/revocation, PDF bytes; structural test for no raw Prisma DTOs.
- Web Vitest: view-level loading/empty/error and filtering; Playwright: registration + check-in and cert issue + verify flows added to the existing four; RBAC denial extended to wing-lead event/certificate scope.
- Full gates at every task: API `pnpm test && pnpm lint && pnpm typecheck && pnpm build`; web (with `AUTH_SECRET` sourced from API `.env` without printing) plus `pnpm e2e`.

## Decisions needing partner approval

1. Camera check-in keeps a manual token fallback and adds `html5-qrcode` to web.
2. Portrait uploads use JSON base64 rather than `multer`.
3. Wing leads can issue certificates only for their own wing's events; event-less issuance is admin-only.
