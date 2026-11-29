# Step 6 — Final parity, hardening and cutover — design

## Intent

Finish the React + Express rewrite so it has full A-01…A-12 parity with the reference Next.js app, passes the same correctness and accessibility rules, and can be cut over without losing data or audit history. Step 6 is the last numbered implementation phase in `2026-11-28-react-express-split-design.md`; after it, only operational cutover remains.

## Why

The client mandated two separate repositories. Steps 1–5 built every public module and all admin modules except A-12. The remaining gaps are role management and the audit viewer, the approved SEO/OG build step, a final hardening/a11y pass, and deployment/cutover documentation. The reference Next.js repo stays untouched until these are done.

## Goals

- Add API and web surfaces for A-12: role/wing management and read-only audit viewer.
- Add build-time static route HTML with per-route metadata and OpenGraph tags for public routes, plus sitemap and robots files.
- Verify rate limits, honeypots, the four required e2e flows, 360px layout and keyboard access; fix only defects found.
- Document single-instance deployment for both repos and a safe cutover from the Next.js app.
- Record new calls in `docs/DECISIONS.md` and keep all gates green.

## Non-goals

- No deletion, rewrite or deployment of the reference Next.js repo.
- No new mobile app, microservices, Kubernetes or multi-instance design.
- No PostgreSQL schema change; migrations and audit triggers carry over.
- No contact inbox, FAQ editor, gallery photo edits or other features already ruled out.

## Anti-goals

- Do not duplicate validators, regexes or RBAC rules outside `@diu-sec/contracts` and `src/shared/rbac.ts`.
- Do not let the SPA be the only permission check; access mutations must be authorised server-side.
- Do not expose raw Prisma rows, edit or delete audit rows, or allow demotion of the last SUPER_ADMIN.
- Do not add a dependency without a reason and a decision-log row.

## Constraints

- Single validator/regex source: `diu-sec-api/src/packages/contracts/src/validators.ts`.
- Every mutation: authenticate → authorize via `requireModule()` → Zod validate → write (transaction when multi-step) → `writeAudit()`.
- Frontend imports only `@diu-sec/contracts` and the API client; backend never imports React.
- Mobile-first ≥360px, keyboard accessible, reduced-motion safe, blue/brutalist tokens.
- No commits, pushes, remotes or worktrees in either rewrite repo; stage only. Never stage exact `.env` or `dist/`.
- Verification: API `pnpm test && pnpm lint && pnpm typecheck && pnpm build`; web same plus `CI=1 pnpm e2e`, with `AUTH_SECRET` sourced silently from the API `.env`.

## Approaches

1. **Single full Step 6 plan (chosen)** — A-12, SEO/OG prerender, hardening/a11y sweep and deployment/cutover docs in one plan, ending with one whole-branch review and final verification. Best match for the approved sequence; one parity gate.
2. Split into parity first and deployment docs second — two smaller reviews but a slower handoff and a gap where the app is feature-complete but undocumented.
3. Minimal A-12 plus deployment docs only — fastest, but drops the partner-approved SEO/OG requirement and the final a11y sweep.

## Decided design

### A-12 API and web

- Reuse the existing `roleAssignmentSchema` in contracts; add only `dto.AccessUserDto`. The router supplies `userId` from the path, so the body stays `{ role, wingId }` and no second validator is created. `emptyToNull`/`emptyToUndefined` already define the `""`/`null`/omit semantics; assigning no role clears `wingId`.
- Add `GET /api/admin/access` and `PATCH /api/admin/access/:id` in a new `features/access` module: `access: "write"` for SUPER_ADMIN only; other roles denied before validation or DB work. The list returns all `User` rows, matching the reference; roles cannot be provisioned before a user's first sign-in. List DTOs contain `id`, `email`, `name`, `role`, `wingId`, `wingName?`.
- Role changes write an `AuditLog` row with actor, `UPDATE`, entity `User`, and before/after snapshots of `{ role, wingId }`. A caller cannot demote or role-clear the last remaining SUPER_ADMIN; the check runs inside the transaction.
- Add web `/admin/access` with a user list, role/wing selects and save button, and `/admin/audit` using the existing filters and read-only table. Add both links to `AdminShell`, but hide them for roles lacking access/audit read permission and show a not-allowed state on those routes before any API call. This follows the existing per-feature role-helper pattern; the API remains the real guard.

### SEO and static routes

- Add one route-to-metadata map for the 14 public module entry paths from README (`/`, `/committee`, `/wings`, `/events`, `/magazine`, `/hall-of-fame`, `/projects`, `/verify`, `/notices`, `/resources`, `/partners`, `/gallery`, `/faq`, `/contact`): title, description, canonical path, OG title/description/image/type. Dynamic detail paths are excluded because they need DB data the build must not read.
- Add a build step after Vite that emits `dist/<route>/index.html` for those entry paths by copying the built shell and injecting the route metadata. It also emits `sitemap.xml` and `robots.txt` containing only those static paths.
- Use the existing `/sec_logo.png` as the single `og:image`; no new asset or per-route images.
- This is **metadata prerendering**, not server-rendered DB content: dynamic lists still load through the SPA. That is the controller's call because the README asks for SEO metadata, OpenGraph, sitemap and robots but does not require crawlable DB content; it avoids a browser/prerender dependency and a build-time database connection. If crawlable content becomes a requirement, that is a new decision with a new dependency.
- Add the build step as a local script using Node built-ins only; log the approach in `docs/DECISIONS.md`.

### Hardening and a11y

- Re-verify, do not redesign: shared Postgres rate limits on join/registration/contact, hidden `website` honeypots on join/contact, signed card tokens, append-only audit, server-side RBAC and the four existing e2e flows.
- Add one Playwright pass over public routes at 360px checking no horizontal overflow, visible focus after keyboard navigation, labelled form controls and reduced-motion CSS. Fix only defects this pass or the reviewer finds.

### Deployment and cutover docs

- `diu-sec-api/docs/deployment.md`: env vars, migrations, bootstrap-only seed, uploads volume at `uploads/`, health check, Node process, reverse-proxy headers that overwrite `x-forwarded-for`, and backups.
- `diu-sec-web/docs/deployment.md`: `pnpm build`, nginx static root and SPA fallback, `/api` and `/uploads` proxying to Express, and the prerendered route files.
- Add a cutover checklist: register the new Google callback `${PUBLIC_SITE_URL}/api/auth/callback`, keep the old Auth.js callback `${NEXT_PUBLIC_SITE_URL}/api/auth/callback/google` until parity, freeze writes on the Next app, run migrations and bootstrap seed, switch nginx, smoke-test, then retire the old deployment. Note that Auth.js cookies are not migrated and admins must sign in again.

## Left to the builder

- Exact DTO field order, status codes and test fixtures, following existing feature patterns.
- The precise nginx config text and script filenames.
- Whether the a11y sweep needs extra assertions beyond the listed checks; keep it small.
- Task decomposition and review packages under the existing SDD ledger.
