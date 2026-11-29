# Step 4 design — magazine, projects, hall of fame, notices

## Intent

Extend the two-repo rewrite with public modules 06, 07, 08 and 10 and admin modules A-07, A-08, A-09 and A-10. Recommended execution: **API first, then web**, one SDD plan with one task per feature and a task review after each, matching Step 3.

This is an addendum to `2026-11-28-react-express-split-design.md`; that document remains the authority for stack, cutover and global rules. The reference Next.js repo stays untouched.

## Scope

| Feature | Public | Admin |
|---|---|---|
| Magazine | `/magazine`, `/magazine/:issueId` — published issues, article reading, PDF download | `/admin/magazine` — issue CRUD, PDF/cover upload, feature flag, article moderation |
| Projects | `/projects` — approved projects, one tag/tech filter, demo + GitHub links | `/admin/projects` — CRUD, GitHub URL validation, review, featured toggle |
| Hall of Fame | `/hall-of-fame` — verified entries, category filter | `/admin/hall-of-fame` — add/edit, verify, optional image upload |
| Notices | `/notices` — published, unexpired, pinned first, category filter | `/admin/notices` — create/edit, publish schedule, expiry, pin |

Out of scope: resources, sponsors, gallery, FAQ/contact (Step 5), deployment, cutover, dashboard/home changes.

## API surface (all prefixed `/api`)

Public reads: `GET /magazine`, `GET /magazine/:issueId`, `GET /projects?tag=`, `GET /hall-of-fame?category=`, `GET /notices?category=`.

Admin reads/writes: `GET|POST /admin/magazine`, `POST /admin/magazine/articles/:id/moderate`; `GET|POST /admin/projects`, `POST /admin/projects/:id/review`; `GET|POST /admin/hall-of-fame`; `GET|POST /admin/notices`.

Every admin mutation follows Step 3 ordering: `requireAdmin()` → `assertCan()` → shared Zod schema → Prisma transaction → `writeAudit()`. No route returns raw Prisma rows; add explicit DTOs to `@diu-sec/contracts/src/dto.ts` and project before JSON. Mount the four routers in `src/app.ts` beside the existing feature routers.

## Key calls

- **DTOs first.** Add `MagazineIssueDto`, `MagazineArticleDto`, `MagazineIssueDetailDto`, `MagazineAdminDto`, `ProjectDto`, `HallOfFameEntryDto`, `NoticeDto` and `NoticeAdminDto`. Timestamps are ISO strings; JSON/array fields stay typed, never `any`.
- **Uploads.** Extend `src/shared/storage.ts` with a base64 PDF upload helper using `MAX_PDF_BYTES` and `application/pdf`; reuse `saveImageUpload` for covers and hall-of-fame images. Write uploads before the DB write, then delete only the newly written files if the write fails. Keep the existing JSON-base64 convention; no `multer`.
- **Magazine.** Public list returns issues with `publishedAt !== null`, featured first then number descending. Detail returns the issue plus `APPROVED` articles newest first; article bodies split on blank lines in the web view. Admin edit preserves existing `pdfUrl`/`coverUrl` when no new upload is supplied. Duplicate issue numbers map P2002 to a clear 409 and clean up new uploads. Approval requires an `issueId`; optional title/body edits are applied in the same transaction.
- **Projects.** Public list returns `APPROVED` projects, featured first then newest. One `tag` query matches either `tags` or `techStack` (reference decision #35). GitHub is validated by the shared `githubRepoSchema` only; no live network request (#36). Review sets `status` and may set `featured` only when approved (#38).
- **Hall of Fame.** Public list returns `verified: true`, category optional, ordered by year descending then person name. Admin save upserts by `id` with optional image upload and cleanup on failure.
- **Notices.** Public list returns `publishAt <= now` and (`expireAt` null or `> now`), ordered pinned first then `publishAt` descending; category optional. Admin list shows all rows. `datetime-local` inputs parse as UTC via the shared `utcDateTimeSchema`; `expireAt` must be after `publishAt` (#38). There is no delete endpoint; scheduling/expiry controls visibility.

## Web surface

New feature folders under `src/features/{magazine,projects,hall-of-fame,notices}` plus thin routes in `src/app/router.tsx`; admin pages stay behind `ProtectedRoute` + `AdminShell`. Add the new public links to `PublicShell` and the new admin links to `AdminShell` in the same pass so routes are discoverable from the UI.

Reuse `apiGet`/`apiPost`/`ApiError`, `useSession`, `public-brutal` tokens, the existing view patterns and the Step 3 loading/empty/error-retry states. Every page is mobile-first ≥360px, keyboard accessible and reduced-motion safe.

- Magazine issue detail renders approved articles as paragraph blocks and links to the stored PDF.
- Projects uses one tag select/input and renders GitHub, demo and contributor lists.
- Hall of Fame uses category chips/buttons and verified-only cards.
- Notices shows pinned first, hides expired rows client-side as well as server-side, and admin exposes publish/expire/pin controls.

## Dependencies

No new runtime dependency. Magazine PDF/cover uploads reuse the existing local storage helper and the shared size/MIME constants. No new regex or validator belongs outside `@diu-sec/contracts`.

## Testing

- API Vitest per feature: DTO projection, RBAC denial (including Publication Editor and Wing Lead matrix rows), public visibility/filter ordering, upload validation and failure cleanup, duplicate issue number, article moderation, project review/featured rule, notice schedule boundaries.
- Web Vitest: loading, empty, error/retry and filter view tests for each feature; assert the new shell links.
- Playwright: add one content-CMS smoke flow — moderate/approve a project and schedule a notice through admin, then assert the public pages show them and an expired notice does not. Keep the four required Step 1/3 flows unchanged.
- Full gates at every task: API `pnpm test && pnpm lint && pnpm typecheck && pnpm build`; web same plus `pnpm e2e`, with `AUTH_SECRET` sourced from API `.env` without printing it.

## Decisions needing partner approval

1. No public article-submission endpoint: the reference only moderates existing `SUBMITTED` articles, so admin approval/edit is the supported flow and seed data supplies submissions.
2. An issue is published when `publishedAt` is set; edit keeps existing PDF/cover unless a new upload is provided.
3. Project GitHub links are format-validated only, and one `tag` filter covers both tags and tech stack.
4. Notices have no delete endpoint; schedule, expiry and pin state control public visibility.
