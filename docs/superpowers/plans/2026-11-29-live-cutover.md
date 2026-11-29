# Live Cutover Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move production traffic from the Next.js reference app to the React SPA + Express API without losing data, audit history or existing certificate links.

**Architecture:** One self-hosted instance of the Express API on port 4000 with a persistent `uploads/` volume, backed by the same PostgreSQL database the Next.js app uses. nginx serves `diu-sec-web/dist` and proxies `/api` and `/uploads` to Express. Both Google callback URLs stay authorized until smoke tests pass; Auth.js cookies are not migrated, so admins sign in again.

**Tech Stack:** Node 22.18+, pnpm, Express 5, Prisma 6, React 19 + Vite 8, nginx, PostgreSQL, Google OAuth.

**Spec:** `docs/superpowers/specs/2026-11-28-step6-final-parity-cutover-design.md`; `diu-sec-api/docs/deployment.md`; `diu-sec-web/docs/deployment.md`; `docs/DECISIONS.md` row 127.

**Status (2026-11-29):** Exact visual parity is PASS — all 80 baselines at 360×740 and 1440×900 are zero-diff, baseline integrity is proven, and API/web gates are green (see `2026-11-29-exact-visual-parity.md`, Task 14). A local `http://localhost` rehearsal passed the proxy, forged-header, audit-trigger, smoke and metadata checks (see `.superpowers/sdd/2026-11-29-live-cutover/progress.md`); interactive Google sign-in and the restored-copy staging rehearsal are still outstanding. Cutover remains BLOCKED on the five operator inputs from Task 1 and a staging GO. Nothing in this plan has been executed against production.

## Global Constraints

- Single instance only; uploads and generated certificate PDFs are local files. No serverless or horizontal scaling.
- The new API uses the **same** PostgreSQL database as the live site; there is no database copy phase. The uploads directory must exist on the new host — copy it if the host changes.
- Freeze writes on the Next.js app before the final backup. No applications, registrations or issuances during cutover.
- Use `pnpm prisma migrate deploy`, never `prisma db push` — migrations install the append-only `AuditLog` triggers, including `BEFORE TRUNCATE`.
- Bootstrap seed is `BOOTSTRAP_ONLY=true`; never set `SEED_DEMO=true` in production.
- `PUBLIC_SITE_URL` (API) and `SITE_URL` (web build) are the same origin, no trailing slash.
- nginx must **overwrite** `X-Forwarded-For` with `$remote_addr`; never use `$proxy_add_x_forwarded_for`.
- Never update, delete or truncate audit rows outside the audited application paths.

## Review Focus

- Google callback not registered → sign-in fails for every admin. Pinned by Task 1 callback check and Task 3 sign-in smoke test.
- Client-supplied `X-Forwarded-For` passing through the proxy → public-form rate limits bypassed. Pinned by Task 2 spoofed-header check.
- Old uploads not copied → previously issued certificate PDFs return 404. Pinned by Task 3 known-file fetch.
- Append-only triggers missing → audit log can be erased. Pinned by Task 2 trigger query.
- Demo seed accidentally used → fake members and certificates in production. Pinned by Task 3 member-count check.

---

### Task 1: Collect inputs and prepare the host

**Files:** None (operator inputs only).

**Interfaces:**
- Consumes: the two deployment guides listed in **Spec**.
- Produces: values for `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `PUBLIC_SITE_URL`, `SUPER_ADMIN_EMAIL`, the target host path and the old uploads directory.

- [ ] **Step 1: Record the five external inputs** — production origin, target host path, Google OAuth client credentials, production `DATABASE_URL`, and the path to the live `uploads/` directory. Confirm `SUPER_ADMIN_EMAIL` is a real `@diu.edu.bd` account.
- [ ] **Step 2: Verify the host toolchain** — run `node -v` (must be 22.18+ or 24+) and `pnpm -v` on the target host.
- [ ] **Step 3: Register the new Google callback** — add `${PUBLIC_SITE_URL}/api/auth/callback` in the Google console. Keep `${NEXT_PUBLIC_SITE_URL}/api/auth/callback/google` authorized. Confirm both appear in the console.
- [ ] **Step 4: Take baseline backups** — run `pg_dump` on the production database and snapshot the live uploads directory. Verify each backup restores to a scratch location before proceeding.

### Task 2: Rehearse against a restored copy

**Files:** None (runs against the restored snapshot, never production).

**Interfaces:**
- Consumes: the backup artifacts and credentials from Task 1.
- Produces: a go/no-go decision and the exact nginx config to use in Task 3.

- [ ] **Step 1: Deploy both apps on staging** against the restored database copy, following "First deploy" in `diu-sec-api/docs/deployment.md` and "Build" in `diu-sec-web/docs/deployment.md`.
- [ ] **Step 2: Check the audit triggers** — query `pg_trigger` for the `AuditLog` triggers, including the `BEFORE TRUNCATE` one. Expected: triggers present. If absent, stop: migrations were not applied.
- [ ] **Step 3: Check proxy IP forwarding** — send a request with a forged `X-Forwarded-For` header through nginx and confirm the API records the real client address. Expected: forged value ignored.
- [ ] **Step 4: Run the smoke suite on staging** — `GET /api/health`, Google sign-in, `/join` application, certificate verify, one admin page. Expected: all pass; admins signed in again after the scheme change.
- [ ] **Step 5: Verify the built SPA metadata** — run `test -f dist/committee/index.html && test -f dist/sitemap.xml && test -f dist/robots.txt`. Expected: exit 0.
- [ ] **Step 6: Record go/no-go** in `.superpowers/sdd/2026-11-29-live-cutover/progress.md` with the observed results.

### Task 3: Execute the cutover

**Files:** None (production operations).

**Interfaces:**
- Consumes: a GO decision from Task 2 and the nginx config from Task 2.
- Produces: a live React + Express deployment with the old app frozen.

- [ ] **Step 1: Freeze writes** on the Next.js deployment and confirm no in-flight applications, registrations or issuances.
- [ ] **Step 2: Redo the final backups** — `pg_dump` and uploads snapshot immediately before the switch.
- [ ] **Step 3: Migrate and bootstrap the shared database** — `pnpm prisma migrate deploy` then `BOOTSTRAP_ONLY=true SUPER_ADMIN_EMAIL='<real-admin>@diu.edu.bd' pnpm prisma:seed`. Expected: no demo rows; member count unchanged from the frozen snapshot.
- [ ] **Step 4: Start the API** — `pnpm build && pnpm start`; confirm `curl http://localhost:4000/api/health` returns `{"status":"ok"}`.
- [ ] **Step 5: Copy uploads** from the live directory onto the new host's `uploads/` volume. Verify a known existing certificate PDF is retrievable at its `/uploads/...` path.
- [ ] **Step 6: Build the SPA** — `SITE_URL=<production-origin> pnpm build` in `diu-sec-web`; confirm the same metadata files as Task 2 Step 5.
- [ ] **Step 7: Switch nginx** to serve `dist/` with the `/api` and `/uploads` proxies from Task 2.
- [ ] **Step 8: Run the production smoke suite** — `GET /api/health`, Google sign-in, `/join` application, certificate verify, an admin page. Expected: all pass.
- [ ] **Step 9: Do not retire the old deployment yet** — keep it available until the next day's checks pass.

### Task 4: Finish and record

**Files:**
- Modify: `diu-sec/docs/DECISIONS.md` (append the cutover completion row)

- [ ] **Step 1: Confirm stability** — re-run the smoke suite after 24 hours and check that admin sign-ins succeeded and no rate-limit bypass was observed.
- [ ] **Step 2: Remove the old Google callback** once nobody needs the Next.js app; keep it until this step.
- [ ] **Step 3: Retire the old deployment** — stop the Next.js app and archive its host, leaving backups intact.
- [ ] **Step 4: Append a decision row** to `docs/DECISIONS.md` with the cutover date, the final origin and the smoke-test evidence. Commit and push.

## Execution Handoff

This plan is waiting on the five inputs from Task 1. Nothing runs against production until they are supplied and Task 2 returns GO. Tell me the inputs, or say that production access is not available yet and I will narrow the plan to a staging rehearsal only.
