# Step 5 design — resources, partners, gallery, FAQ and contact

## Intent

Extend the two-repo rewrite with public modules 11–14 (`/resources`, `/partners`, `/gallery`, `/faq`, `/contact`) and admin module A-11 (`/admin/resources`, `/admin/sponsors`, `/admin/gallery`). Recommended execution: **API first, then web**, one SDD plan with one task per feature and a fresh implementer/reviewer per task, matching Step 4. Stage only — no commits, pushes, remotes or worktrees.

This is an addendum to `2026-11-28-react-express-split-design.md`; that document remains the authority for stack, cutover and global rules. The reference Next.js repo stays untouched until parity.

## Scope

| Feature | Public | Admin | Contract |
|---|---|---|---|
| Resources (11) | `/resources`, type filter chips | `/admin/resources` — add/edit CP sheets, roadmaps, repos, interview guides | `resourceSchema`, `resourceFilterSchema` (already exist) |
| Partners (12) | `/partners`, grouped by partner / sponsor / faculty advisor | `/admin/sponsors` — add/edit entries, optional logo upload | `sponsorSchema` (already exists) |
| Gallery (13) | `/gallery`, category chips, native-dialog lightbox | `/admin/gallery` — album add/edit with cover upload, add photos | `galleryAlbumSchema`, `galleryPhotoSchema`, `galleryFilterSchema` (already exist) |
| FAQ (14) | `/faq`, `<details>` Q&A | none | read-only public API over seeded `Faq` rows |
| Contact (14) | `/contact` form | none | POST with shared rate limit + honeypot, stored and audited |

FAQ content comes from the seeded database and has **no admin editor**: A-11 lists only resources, sponsors and media. Contact has **no admin inbox** (reference decision): messages are stored and audited, not surfaced in the panel. No delete routes are added for any supporting entity — the module tables do not ask for them.

## API (`diu-sec-api`)

One feature folder per domain under `src/features/<domain>/` with `queries.ts`, `service.ts` and `router.ts`, following the Step 4 notices feature exactly. Mount routers in `src/app.ts`. Every admin route calls `requireUser(req, prisma)` then `requireModule(actor, "<module>", "read"|"write")` **before** parsing the body. Existing RBAC modules apply unchanged: `resources` (super admin, GS, wing lead), `sponsors` (super admin, GS), `gallery` (super admin, GS, publication editor).

| Endpoint | Behaviour |
|---|---|
| `GET /api/resources?type=` | All resources; valid `resourceFilterSchema` type filters, invalid/missing type means all; newest first. Returns `{ resources }` |
| `GET /api/admin/resources` | All resources, newest first; `{ resources }` |
| `POST /api/admin/resources` | `resourceSchema` upsert by optional `id`; returns the DTO with **201 when created, 200 when updated** |
| `GET /api/partners` | All sponsors ordered by `order`, then name; `{ sponsors }` |
| `GET /api/admin/sponsors` | Same row set and DTO; `{ sponsors }` |
| `POST /api/admin/sponsors` | `sponsorSchema` upsert; optional base64 `logo` field saved via `saveImageUpload` |
| `GET /api/gallery?category=` | Albums with their photos; valid `galleryFilterSchema` category filters; photos ordered by `order`; `{ albums }` |
| `GET /api/admin/gallery` | All albums with photos; `{ albums }` |
| `POST /api/admin/gallery` | `galleryAlbumSchema` upsert; optional base64 `cover` field |
| `POST /api/admin/gallery/photos` | `galleryPhotoSchema` + required base64 `photo` field; creates a photo, no update route |
| `GET /api/faq` | All FAQs by `order`; `{ faqs }` — public, read-only |
| `POST /api/contact` | `contactSchema`; stored in `ContactMessage`, audited, returns `{ sent: true }` |

### Upsert and audit rules

- `upsert*` services take `(input, actorId, db = prisma)`, parse with the shared Zod schema, generate an id with `randomUUID()` when absent, and do `findUnique` + `write` + `writeAudit` inside one serializable transaction. Return `{ saved, created }` where `created = !before`; routers derive the status from that flag. Never derive CREATE/UPDATE from a client `id` (Step 4 regression class).
- Audit snapshots come from the stored row through the DTO mapper; `entity` is `Resource`, `Sponsor`, `GalleryAlbum`, `GalleryPhoto` or `ContactMessage`; `action` is `CREATE` or `UPDATE`. Every mutation is audited, including public contact (with `actorId: null`, as on `/join`).
- Uploads: base64 fields are saved by the router before the service call; only **newly written** URLs are removed if validation, the write or the audit fails. An omitted upload field preserves the existing `logoUrl`/`coverUrl` from the database; no route clears an image. Image MIME/size checks stay in the shared storage helpers.
- Contact: honeypot first (`isBot` → `{ sent: true }`, no rate-limit count, no write, no audit), then `rateLimited("contact", clientIp(req), db)` → 429 with the existing `TOO_MANY` message, then Zod, then the transactional write + audit. Reuse the helpers in `src/shared/`; do not duplicate the honeypot field name or rate-limit logic.
- DTOs are added to `src/packages/contracts/src/dto.ts` only: `ResourceDto`, `SponsorDto`, `GalleryPhotoDto`, `GalleryAlbumDto` (with photos), `FaqDto`, and their payload wrappers (`*PageDto` / admin wrappers where needed). Dates are ISO strings. No new validators, regexes or dependencies.

## Web (`diu-sec-web`)

One feature folder per domain under `src/features/<domain>/` with a thin page component plus exported, testable view/state helpers, following `src/features/projects` and `src/features/notices`. Pages use `apiGet`/`apiPost`, the existing blue/brutalist classes and the existing heading classes from Step 4; no duplicated form primitives.

- Each data-backed page has explicit `loading`, empty and retryable error states; filters preserve the current selection. Rows are keyed by id and external links use `target="_blank" rel="noreferrer"` with visible focus styles.
- Resources and gallery filters are chip buttons with `aria-pressed`; invalid API filter values render the unfiltered list. A custom fallback is shown for albums with no cover or photos.
- Partners are grouped in the web page by `SPONSOR_KINDS`; missing logos fall back to the sponsor initial.
- Gallery lightbox: native `<dialog>` opened with `showModal()`, focus moved to Close and returned to the trigger on close, `ArrowLeft`/`ArrowRight` navigation, `aria-label` on the dialog, and no dependency. Photos use plain `<img>` with meaningful alt text (caption or album/position).
- FAQ uses `<details>/<summary>` with an empty state.
- Contact form sends `name`, `email`, `message` and the hidden `website` honeypot; it shows a success message or the API error with retry, and disables the button while pending.
- Shells: add Resources, Partners, Gallery, FAQ and Contact to `PublicShell`; add Resources, Partners and Gallery to `AdminShell`. Admin pages still rely on API-side RBAC for 403 handling (the SPA route guard only checks authentication). Router entries use `ProtectedRoute` + `AdminShell` for the three admin pages.

## Seed and tests

- Seed demo content only when `SEED_DEMO=true` and not bootstrap-only: one resource of each type, one sponsor of each kind, two gallery albums with generated local SVG placeholder photos, and 4–6 FAQs covering eligibility, lab locations, events and contact. Use fixed ids and `update: {}` so re-seeding never overwrites an admin's edits. Bootstrap-only seeding stays data-free.
- API Vitest per feature: public DTO shape/order/filter, validation 400, unauthenticated 401, wrong-role and read-only 403, bogus-id 201 + `CREATE` audit with `before: null`, edit 200 + `UPDATE` audit with populated snapshots, upload rollback on failure, contact happy path/honeypot/rate limit.
- Web Vitest per feature: exported filter/list/view helpers, loading/empty/error states, contact payload including honeypot, and lightbox keyboard/focus behaviour where practical.
- Playwright: one smoke test visits all five new public routes, asserts headings and no error state, creates one throwaway album with a photo through the admin API so the lightbox check is deterministic, opens and closes the dialog with the keyboard, and submits one contact message with a unique email. No delete routes exist, so throwaway rows are left behind; tests never assert global row counts and never mutate seeded rows.

## Out of scope

FAQ admin CRUD, a contact admin inbox, delete endpoints, image-clearing edits, live GitHub/network checks, new dependencies, changes to the reference Next.js repo, and cutover/deployment work (Step 6).

## Decisions to record in `DECISIONS.md` on approval

- FAQ is seeded database content with a read-only API; A-11 has no FAQ editor.
- Contact is stored and audited with shared rate limiting and the `website` honeypot, with no admin inbox, matching the reference app.
- Supporting upserts derive audit action and HTTP status from a transaction-time `before` snapshot, not the client-supplied id.
- Gallery photos have no delete or update route; albums keep their existing cover when edited without a new upload.
- Step 5 Playwright creates one throwaway gallery album/photo via the admin API plus one contact submission, and leaves both because no delete routes exist.
