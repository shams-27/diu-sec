# Auth, Membership and Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the first product vertical slice to the two new repos: Google `@diu.edu.bd` SSO with server-enforced RBAC and append-only audit, public membership apply with an instant ID card, admin membership review, and the A-01 dashboard.

**Architecture:** Express owns all trust boundaries: it exchanges Google codes, signs an httpOnly session cookie with Node `crypto`, re-reads `User.role`/`wingId` on every authenticated request, and applies the shared RBAC matrix before any read or mutation. The React SPA owns routing and presentation only; it calls explicit `/api/*` DTOs with `credentials: "include"` and never imports Prisma.

**Tech Stack:** Express 5, TypeScript strict, Prisma 6, PostgreSQL, Zod 3 via `@diu-sec/contracts`, Node `crypto`, React 19, React Router 7, Vite 8, Tailwind 4, Vitest 5, Playwright.

**Spec:** `/home/shams/Projects/diu-sec/docs/superpowers/specs/2026-11-28-react-express-split-design.md` (steps 2 and 6), plus `README.md` sections 5, 7 (01/04), 8 (A-01/A-02/A-12) and 9 in the reference repo.

## Global Constraints

- Work in `/home/shams/Projects/diu-sec-api` and `/home/shams/Projects/diu-sec-web`; add no remotes, no commits, no pushes.
- Frontend never imports Prisma or backend runtime code; backend never imports React.
- Regexes and Zod schemas live only in `diu-sec-api/src/packages/contracts/src/validators.ts`; `src/shared/validators.ts` re-exports them.
- Every mutation: authenticate → authorize with `can()`/`assertCan()` → Zod validate → write (transaction when multi-step) → `writeAudit()`.
- AuditLog is append-only: no update, delete or truncate code path; the copied SQL trigger remains unchanged.
- Wing Leads read only their own wing; UI hiding never replaces a server check.
- `RateLimitBucket` uses Postgres: 30 submissions per IP per 10-minute window; reverse proxy must overwrite `x-forwarded-for`.
- Honeypot field is exactly `website`; bots are silently accepted with no write or audit.
- Member ID regex is `XXX-35-XXX` (`^\d{3}-35-\d{3,4}$`); institutional email must end with `@diu.edu.bd`.
- Member card numbers are `SEC-<UTC year>-<4-digit sequence>`; revoked/rejected members keep their number and REISSUE reuses it.
- All public/admin pages and routes need loading, empty and error states; minimum width 360px, keyboard accessible, reduced motion respected.
- No new dependencies. `pdf-lib` and `qrcode` are already installed in the API repo.
- Before UI work, invoke the `ui-ux-pro-max` skill and copy the accepted `docs/design-system.md` from the reference repo into `diu-sec-web/docs/design-system.md`; use the existing blue/brutalist tokens. Read `ui-styling` guidance before styling changes.
- Local verification needs PostgreSQL with copied migrations applied and a seeded admin/wings. Use `BOOTSTRAP_ONLY=true pnpm prisma:seed` for bootstrap data.

## Review Focus

- **Unverified or non-DIU Google account:** callback rejects before creating a session — covered by Task 2 callback tests.
- **Wing Lead cross-wing access:** list and dashboard queries are force-filtered by `actor.wingId`, not merely hidden in the SPA — covered by Task 4 and Task 5 mock-query tests.
- **Concurrent/duplicate join submission:** unique index and serializable transaction return a clear 409 instead of two members — covered by Task 3 service tests.
- **Public form abuse:** the 31st submission in a window returns 429 and a filled `website` field produces no write or audit — covered by Task 3 router/service tests.
- **Revoked or rejected card:** PDF endpoint checks current DB status and rejects a stale card token; REISSUE restores the same number — covered by Task 3 and Task 4 tests.
- **Audit tampering:** `writeAudit` only calls `create`, and the copied migration contains both row and `TRUNCATE` triggers — covered by Task 2 audit tests.

---

### Task 1: API foundation, env and seed

**Files:**
- Create: `diu-sec-api/src/config/env.ts`, `diu-sec-api/src/shared/db.ts`, `diu-sec-api/src/shared/errors.ts`, `diu-sec-api/src/shared/audit.ts`, `diu-sec-api/prisma/seed.ts`, `diu-sec-api/docs/DECISIONS.md`
- Modify: `diu-sec-api/src/app.ts`, `diu-sec-api/.env.example`, `diu-sec-api/tsconfig.check.json`, `diu-sec-api/tests/bootstrap.test.ts`
- Test: `diu-sec-api/tests/foundation.test.ts`, `diu-sec-api/tests/seed.test.ts`

**Interfaces:**
- Consumes: existing `app.get("/api/health")` and copied `prisma/schema.prisma`.
- Produces:
  - `loadEnv(env?: NodeJS.ProcessEnv): AppEnv` with `{ databaseUrl, authSecret, googleClientId, googleClientSecret, publicSiteUrl, superAdminEmail, seedDemo, bootstrapOnly }`.
  - `prisma: PrismaClient`.
  - `HttpError`, `asyncRoute`, `sendError(res, error)`.
  - `AuditAction`, `AuditInput`, `writeAudit(input: AuditInput, client?: PrismaClient | Prisma.TransactionClient): Promise<void>`.
  - Seed entry point runs with `tsx prisma/seed.ts`.

- [ ] **Step 1: Write failing foundation tests**

```ts
// tests/foundation.test.ts
it("rejects a missing AUTH_SECRET", () => {
  expect(() => loadEnv({ DATABASE_URL: "postgres://x", AUTH_SECRET: "" })).toThrow(/AUTH_SECRET/);
});
it("keeps the health route outside the DB layer", async () => {
  // use createApp().listen(0) + fetch /api/health exactly as tests/health.test.ts does
});
it("writes audit rows with null-safe actor and JSON fields", async () => {
  const create = vi.fn().mockResolvedValue({});
  await writeAudit(
    { actorEmail: "a@diu.edu.bd", action: "CREATE", entity: "Member", entityId: "m1", after: { id: "m1" } },
    { auditLog: { create } } as never,
  );
  expect(create).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ actorId: null, actorEmail: "a@diu.edu.bd", action: "CREATE", entity: "Member" }),
  }));
});
it("never exposes an audit update or delete path", () => {
  const source = readFileSync("src/shared/audit.ts", "utf8");
  expect(source).not.toMatch(/\.(update|delete|deleteMany|truncate)\s*\(/);
});
it("keeps the append-only TRUNCATE trigger in the copied SQL", () => {
  const sql = readFileSync("prisma/migrations/20261127182437_rate_limit_buckets/migration.sql", "utf8");
  expect(sql).toContain("BEFORE TRUNCATE ON \"AuditLog\"");
});
```

- [ ] **Step 2: Run the foundation tests to verify they fail**

Run: `cd /home/shams/Projects/diu-sec-api && pnpm test tests/foundation.test.ts`
Expected: FAIL with unresolved imports for `../src/config/env.js`, `../src/shared/audit.js`.

- [ ] **Step 3: Implement the foundation**

`loadEnv` throws on missing `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`; defaults `PUBLIC_SITE_URL` to `http://localhost:4000`; parses `SEED_DEMO === "true"` and `BOOTSTRAP_ONLY === "true"`. `writeAudit` mirrors the reference `audit.ts`: `actorId ?? null`, `actorEmail ?? null`, `entityId ?? null`, `before ?? undefined`, `after ?? undefined`, `createdAt` left to Prisma. `asyncRoute` wraps Express async handlers and forwards errors; `sendError` maps `HttpError.status` and unknown errors to 500 without leaking stack traces. `src/shared/db.ts` exports a single `PrismaClient`. Add `app.set("trust proxy", 1)` before existing middleware. Add `prisma/**/*.ts` to `tsconfig.check.json` include so the seed test type-checks while `tsconfig.json`'s build output remains `src` only.

- [ ] **Step 4: Append decision rows 107–112 to the reference decision log**

In `/home/shams/Projects/diu-sec/docs/DECISIONS.md`, append rows dated `2026-11-28`:
107 — HMAC/JWT session and Google state cookie built with Node crypto, role/wing refreshed from `User` per request; 108 — signed membership card token plus API PDF with Latin-1 names and SPA canvas PNG; 109 — Phase 2 dashboard bars are CSS-only, Recharts deferred; 110 — the SPA health diagnostic page moves to `/health` while the API keeps `/api/health`; 111 — join rate limit/honeypot and audit-read API ship in Phase 2; 112 — `BOOTSTRAP_ONLY=true` is accepted as an alias for non-demo seed and default seed remains admin + wings.

- [ ] **Step 5: Write the failing seed tests**

```ts
// tests/seed.test.ts
it("bootstraps only the admin and five wings by default", async () => {
  const prisma = mockPrisma({ userFindUnique: null });
  process.env.SEED_DEMO = "false";
  await import("../prisma/seed.js");
  expect(prisma.wing.upsert).toHaveBeenCalledTimes(5);
  expect(prisma.member.create).not.toHaveBeenCalled();
});
it("creates the two pending applicants in demo mode", async () => {
  // seed with SEED_DEMO=true; assert pending.web@diu.edu.bd and pending.ai@diu.edu.bd
});
```

- [ ] **Step 6: Run the seed tests to verify they fail**

Run: `cd /home/shams/Projects/diu-sec-api && pnpm test tests/seed.test.ts`
Expected: FAIL because `prisma/seed.ts` does not exist.

- [ ] **Step 7: Implement `prisma/seed.ts`**

Port the reference seed: five wings by slug (`competitive-programming`, `web-mobile-dev`, `ai-ml`, `cyber-security-devops`, `ui-ux`); `SUPER_ADMIN_EMAIL` lowercased with default `president@diu.edu.bd`; `User.role = "SUPER_ADMIN"`; non-demo upserts use `update: {}` so reruns do not overwrite edits. Demo mode adds the reference approved members, wing-lead account, two pending applicants, published/past events with registrations, and `DIU-SEC-CERT-A1B2C3`. Replace `NEXT_PUBLIC_SITE_URL` with `PUBLIC_SITE_URL ?? "http://localhost:4000"`. Avoid module-level side effects: export `runSeed(prisma, env, fetchImpl?)` and call it only when executed directly.

- [ ] **Step 8: Run all API foundation tests**

Run: `cd /home/shams/Projects/diu-sec-api && pnpm test tests/foundation.test.ts tests/seed.test.ts tests/health.test.ts tests/bootstrap.test.ts`
Expected: PASS, at least 10 tests.

- [ ] **Step 9: Verify the build gate**

Run: `cd /home/shams/Projects/diu-sec-api && pnpm lint && pnpm typecheck && pnpm build`
Expected: all exit 0.

---

### Task 2: Google SSO, session, RBAC and audit API

**Files:**
- Create: `diu-sec-api/src/shared/session.ts`, `diu-sec-api/src/shared/auth.ts`, `diu-sec-api/src/shared/rbac.ts`, `diu-sec-api/src/shared/require-user.ts`, `diu-sec-api/src/shared/honeypot.ts`, `diu-sec-api/src/shared/rate-limit.ts`, `diu-sec-api/src/types/express.d.ts`, `diu-sec-api/src/features/auth/{service,router}.ts`, `diu-sec-api/src/features/audit/router.ts`
- Modify: `diu-sec-api/src/app.ts`
- Test: `diu-sec-api/tests/auth.test.ts`, `diu-sec-api/tests/rbac.test.ts`, `diu-sec-api/tests/require-user.test.ts`, `diu-sec-api/tests/rate-limit.test.ts`

**Interfaces:**
- Consumes: `loadEnv`, `prisma`, `writeAudit` from Task 1; `isDiuEmail`, `Role`, `auditFilterSchema` from `@diu-sec/contracts`.
- Produces:
  - `SESSION_COOKIE = "diu_sec_session"`, `SESSION_MAX_AGE_SECONDS = 604800`, `SessionUser`, `Session`, `signSession(user, secret, now?)`, `verifySession(token, secret, now?)`, `readCookie(req, name)`, `sessionCookieOptions(siteUrl)`.
  - `OAUTH_STATE_COOKIE = "diu_sec_oauth_state"`, `GoogleConfig`, `GoogleProfile`, `getGoogleConfig(env?)`, `googleAuthUrl(config, state)`, `signOAuthState(secret, now?)`, `verifyOAuthState(value, secret, now?)`, `exchangeCode(code, config, fetchImpl?)`.
  - `AdminModule`, `Action`, `Actor`, `AdminActor`, `can(actor, module, action, resourceWingId?)`, `assertCan(actor, module, action, resourceWingId?)`, `ForbiddenError`.
  - `sessionUserForEmail(email, name, db?)`, `requireUser(req, db?)`, `requireModule(actor, module, action, resourceWingId?)`.
  - `HONEYPOT_FIELD = "website"`, `isBot(body)`.
  - `WINDOW_MS = 600000`, `LIMIT = 30`, `rateLimited(bucket, ip, db?)`.
  - Routers mounted at `/api/auth` and `/api/admin/audit`.

- [ ] **Step 1: Write failing auth/session tests**

```ts
// tests/auth.test.ts
it("rejects a non-DIU Google profile before a session is issued", async () => {
  const profile = await exchangeCode("code", config, fakeFetch({ email: "person@gmail.com", verified: true }));
  expect(isDiuEmail(profile.email)).toBe(false);
  // callback test asserts 403 and no Set-Cookie session
});
it("rejects an unverified Google profile", async () => { /* 403, no cookie */ });
it("round-trips a signed session and expires it", () => {
  const token = signSession(user, "secret", new Date("2026-11-28T00:00:00Z"));
  expect(verifySession(token, "secret", new Date("2026-11-28T01:00:00Z"))?.user.email).toBe(user.email);
  expect(verifySession(token, "secret", new Date("2026-12-10T00:00:00Z"))).toBeNull();
  expect(verifySession(token, "wrong-secret")).toBeNull();
});
it("refreshes role and wingId from the User row on /api/auth/me", async () => {
  // mock prisma.user.findUnique to return role WING_LEAD, wingId w1
  // assert response user.role === "WING_LEAD" and wingId === "w1" despite stale cookie claims
});
it("audits LOGIN on callback", async () => { /* writeAudit called with action LOGIN */ });
```

- [ ] **Step 2: Run auth tests to verify they fail**

Run: `cd /home/shams/Projects/diu-sec-api && pnpm test tests/auth.test.ts`
Expected: FAIL with unresolved imports.

- [ ] **Step 3: Implement Google OAuth and session**

`googleAuthUrl` uses `https://accounts.google.com/o/oauth2/v2/auth` with `response_type=code`, `scope=openid email profile`, `prompt=select_account`, `access_type=online`, state, client id and redirect `${publicSiteUrl}/api/auth/callback`. `exchangeCode` posts to `https://oauth2.googleapis.com/token`, then GETs `https://openidconnect.googleapis.com/v1/userinfo` with the access token; all network access goes through the injected `fetchImpl`. `signSession` and `verifySession` use base64url JSON + HMAC-SHA256 with Node `crypto.timingSafeEqual`. Session payload claims: `sub`, `email`, `name`, `id`, `role`, `wingId`, `iat`, `exp`; `exp = now + 604800s`. `sessionCookieOptions` sets `httpOnly`, `sameSite: "lax"`, `secure` when `publicSiteUrl` starts with `https://`, `path: "/"`, `maxAge`. OAuth state cookie is httpOnly, short-lived (10 minutes), same HMAC scheme. Callback rejects missing/invalid state, failed exchange, `email_verified !== true`, and `!isDiuEmail(email)` before setting a session. `GET /api/auth/me` re-reads `User` by lowercase email and returns the DB values, falling back to `role: null`, `wingId: null` when no row exists. `POST /api/auth/logout` clears both cookies.

- [ ] **Step 4: Implement RBAC and request guard**

Mirror the reference matrix exactly in `rbac.ts`, using the key `hallOfFame`:
`dashboard` = `read/read/own_read/read`; `members` = `write/write/own_read/none`; `committee` = `write/write/none/none`; `wings` = `write/write/own_write/none`; `events` = `write/write/own_write/none`; `certificates` = `write/write/own_write/none`; `magazine` = `write/write/none/write`; `projects` = `write/write/write/write`; `hallOfFame` = `write/write/none/write`; `notices` = `write/write/none/write`; `resources` = `write/write/write/none`; `sponsors` = `write/write/none/none`; `gallery` = `write/write/none/write`; `access` = `write/none/none/none`; `audit` = `read/read/none/none`. Column order is `SUPER_ADMIN / GENERAL_SECRETARY / WING_LEAD / PUBLICATION_EDITOR`. `own_read` and `own_write` require a non-null `actor.wingId` equal to `resourceWingId`. `requireUser` parses the session cookie, calls `verifySession`, re-reads the User row, and throws `HttpError(401)` for no/invalid session; `requireModule` throws `ForbiddenError(403)`. Add `src/types/express.d.ts` augmenting `Request` with optional `actor`.

- [ ] **Step 5: Write and run RBAC tests**

```ts
// tests/rbac.test.ts
it.each([
  ["SUPER_ADMIN", "members", "write", true],
  ["GENERAL_SECRETARY", "audit", "write", false],
  ["WING_LEAD", "members", "read", false],
  ["WING_LEAD", "members", "read", true], // with matching resourceWingId
  ["PUBLICATION_EDITOR", "dashboard", "read", true],
  [null, "dashboard", "read", false],
])("resolves %s on %s/%s", (role, module, action, expected) => { /* can(...) */ });
it("denies a wing lead with no wingId even for own_read", () => { /* false */ });
```

```ts
// tests/rate-limit.test.ts
it("allows 30 requests and blocks the 31st in the same window", async () => { /* mocked bucket count */ });
it("resets the bucket when windowStart is older than 10 minutes", async () => { /* assert update count: 1 */ });
it("uses the first forwarded IP", () => {
  expect(clientIp({ headers: { "x-forwarded-for": "10.0.0.1, 10.0.0.2" } } as never)).toBe("10.0.0.1");
});
it("denies a wing lead access to /api/admin/audit", async () => { /* 403 */ });
```

Run: `cd /home/shams/Projects/diu-sec-api && pnpm test tests/rbac.test.ts tests/require-user.test.ts tests/rate-limit.test.ts`
Expected: FAIL before implementation, then PASS after Step 6.

- [ ] **Step 6: Implement audit read API and rate-limit helpers**

`GET /api/admin/audit`: `requireModule(actor, "audit", "read")`, parse query with `auditFilterSchema` (empty strings become undefined), `findMany({ where, orderBy: { createdAt: "desc" }, take: 100 })`, return `{ rows }`. `rateLimited(bucket, ip, db?)` ports the reference raw SQL: key `${bucket}:${ip}`, reset when `windowStart <= now - WINDOW_MS`, increment, 24-hour cleanup, return `count > LIMIT`. Keep `clientIp(req)` reading the first `x-forwarded-for` value, then `x-real-ip`, then `"unknown"`. `isBot` trims `body[HONEYPOT_FIELD]`.

- [ ] **Step 7: Run all Task 2 tests and the build gate**

Run: `cd /home/shams/Projects/diu-sec-api && pnpm test tests/auth.test.ts tests/rbac.test.ts tests/require-user.test.ts tests/rate-limit.test.ts tests/foundation.test.ts && pnpm lint && pnpm typecheck && pnpm build`
Expected: all PASS/exit 0.

---

### Task 3: Public wings, membership apply, rate limit and ID card

**Files:**
- Create: `diu-sec-api/src/features/wings/router.ts`, `diu-sec-api/src/features/members/{service,card,router}.ts`, `diu-sec-api/src/features/members/queries.ts`
- Modify: `diu-sec-api/src/app.ts`, `diu-sec-api/src/packages/contracts/src/dto.ts`
- Test: `diu-sec-api/tests/members-public.test.ts`

**Interfaces:**
- Consumes: `memberApplicationSchema`, `SubmitState`, `MemberApplicationDto` from contracts; `prisma`, `writeAudit`, `rateLimited`, `isBot`, `signSession`-style HMAC helpers from earlier tasks.
- Produces:
  - `GET /api/wings` → `{ wings: Array<{ id, slug, name }> }`.
  - `POST /api/members` → 201 `{ memberId, cardToken, member: { id, name, studentId, status, memberCardNo, wingPrefId } }`; 409 duplicate; 429 rate limited; 400 Zod failure; bot → 200 `{ memberId: "", cardToken: "" }` with no write.
  - `GET /api/members/:id/card.pdf?token=...` → PDF or 404/403/422; `application/pdf`.
  - `submitMember(input, ip, db?)`, `signCardToken(memberId, secret)`, `verifyCardToken(token, memberId, secret)`, `renderMemberCardPdf(member)`, `getPublicMember(id, db?)`.
  - `MemberPublicDto`, `WingOptionDto` added to `dto.ts`.

- [ ] **Step 1: Write failing public-membership tests**

```ts
// tests/members-public.test.ts
it("creates a PENDING member with a card number reserved inside a transaction", async () => {
  // mock prisma.$transaction to expose tx.member.create/count; assert data.status PENDING and memberCardNo starts SEC-2026-
});
it("returns 409 for a duplicate student ID or email", async () => { /* P2002 mapped to 409 */ });
it("returns 400 with the shared ID/email guidance on bad input", async () => { /* 221-35-12 and gmail.com */ });
it("silently accepts a honeypot bot without writing or auditing", async () => { /* website field filled */ });
it("signs a card token that cannot be replayed for another member", async () => {
  expect(verifyCardToken(signCardToken("m1", "s"), "m2", "s")).toBe(false);
});
it("rejects a PDF request when the current member status is REVOKED", async () => { /* 403 */ });
it("returns 422 for a name pdf-lib's standard font cannot encode", async () => { /* non-Latin-1 name */ });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd /home/shams/Projects/diu-sec-api && pnpm test tests/members-public.test.ts`
Expected: FAIL with unresolved imports.

- [ ] **Step 3: Implement membership service and router**

`submitMember` validates with `memberApplicationSchema`, silently returns `{ memberId: "", cardToken: "" }` when `isBot`, checks `rateLimited("join", ip)` before parsing, finds duplicates on studentId OR email, then uses `$transaction({ isolationLevel: "Serializable" })` to allocate `nextMemberCardNo(tx, new Date())`, create the member, and `writeAudit(..., tx)` with `actorId: null`, `actorEmail: input.email`, `action: "CREATE"`, `entity: "Member"`. Map Prisma `P2002` to `HttpError(409, "DUPLICATE_MEMBER", ...)`, `P2034` to `HttpError(409, "RETRY", ...)`. `nextMemberCardNo` counts rows with prefix `SEC-<UTC year>-` and pads the next number to four digits. `GET /api/wings` returns all five wings ordered by name.

- [ ] **Step 4: Implement the card token and PDF**

`signCardToken` and `verifyCardToken` use the same base64url HMAC scheme as sessions but a distinct payload `{ memberId }` and no expiry. On PDF request, verify token against `:id`, load the member, allow `PENDING`/`APPROVED` only, and render with `pdf-lib` standard fonts. Validate the recipient name against Latin-1 before drawing; unsupported scripts return 422 with a message directing the user to the PNG preview. Filename: `diu-sec-id-${studentId}.pdf`. Do not add `multer`, `canvas` or any new dependency.

- [ ] **Step 5: Run the build gate**

Run: `cd /home/shams/Projects/diu-sec-api && pnpm test && pnpm lint && pnpm typecheck && pnpm build`
Expected: all exit 0.

---

### Task 4: Admin membership review and CSV export

**Files:**
- Create: `diu-sec-api/src/features/members/admin.ts`
- Modify: `diu-sec-api/src/features/members/router.ts`, `diu-sec-api/src/features/members/queries.ts`
- Test: `diu-sec-api/tests/members-admin.test.ts`

**Interfaces:**
- Consumes: `requireUser`, `requireModule`, `memberReviewSchema`, `memberFilterSchema`, `writeAudit`, `prisma` from earlier tasks.
- Produces:
  - `GET /api/admin/members?status=&wingPrefId=` → `{ members: Array<MemberPublicDto & { email, batch, phone, createdAt }> }`, max 100 rows.
  - `POST /api/admin/members/:id/review` body `{ decision }` → 200 updated DTO; 403 cross-wing; 400 invalid decision; 409 serialization retry.
  - `GET /api/admin/members/export.csv` → CSV with headers `Student ID,Name,Email,Batch,Wing,Status,Member Card No` and formula-prefix guard.
  - `reviewMember(actor, memberId, decision, db?)`, `getMemberQueue(filter, actor, db?)`, `membersToCsv(rows)`.

- [ ] **Step 1: Write failing admin-membership tests**

```ts
// tests/members-admin.test.ts
it("forces a wing lead's queue to their own wing", async () => {
  const actor = { id: "u1", email: "lead@diu.edu.bd", role: "WING_LEAD", wingId: "w1" };
  await getMemberQueue({ status: undefined, wingPrefId: "w2" }, actor);
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ wingPrefId: "w1" }) }));
});
it("denies a wing lead reviewing another wing's member", async () => { /* 403, no update, no audit */ });
it("reuses the existing card number on REISSUE", async () => { /* SEC-2026-0001 unchanged, status APPROVED */ });
it("does not allocate a number for REJECT", async () => { /* memberCardNo unchanged */ });
it("audits the decision with before/after snapshots", async () => { /* action APPROVE/REJECT/... */ });
it("prefixes CSV formula values with a single quote", async () => {
  expect(membersToCsv([{ name: "=SUM(A1)", ... }])).toContain("'=SUM(A1)");
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd /home/shams/Projects/diu-sec-api && pnpm test tests/members-admin.test.ts`
Expected: FAIL with unresolved imports.

- [ ] **Step 3: Implement review and queries**

`reviewMember` reads `{ status, memberCardNo, cardIssuedAt, wingPrefId }` before the update, calls `assertCan(actor, "members", "write", before.wingPrefId)`, no-ops when the target status already matches, reuses `memberCardNo` for APPROVE/REISSUE and allocates only when missing, maps decisions to `APPROVED | REJECTED | REVOKED`, updates `cardIssuedAt` only when a number is active, writes audit with `before`/`after`, and maps `P2034` to `HttpError(409, "RETRY", ...)`. All writes happen in one serializable transaction. `getMemberQueue` and export query use `take: 100`, order by `createdAt desc`, and override any supplied `wingPrefId` for wing leads.

- [ ] **Step 4: Implement CSV export**

`membersToCsv` escapes quotes by doubling them and prefixes any value beginning with `=`, `+`, `-` or `@` with a single quote. The route calls `requireModule(actor, "members", "read")`, forces wing scope, audits `EXPORT` with `{ rows, status, wingId }` in `after`, and responds with `text/csv; charset=utf-8` and `attachment; filename="diu-sec-members.csv"`.

- [ ] **Step 5: Run the build gate**

Run: `cd /home/shams/Projects/diu-sec-api && pnpm test tests/members-admin.test.ts && pnpm test && pnpm lint && pnpm typecheck && pnpm build`
Expected: all exit 0.

---

### Task 5: Dashboard API

**Files:**
- Create: `diu-sec-api/src/features/dashboard/{queries,router}.ts`
- Modify: `diu-sec-api/src/app.ts`, `diu-sec-api/src/packages/contracts/src/dto.ts`
- Test: `diu-sec-api/tests/dashboard.test.ts`

**Interfaces:**
- Consumes: `requireUser`, `requireModule`, `prisma` from earlier tasks.
- Produces:
  - `dashboardScopes(actor)` → `{ member, event, wing }` Prisma `where` fragments.
  - `dashboardData(actor, db?)` → `{ cards: Array<{ label: string; value: number }>; chart: Array<{ name: string; members: number }> }`.
  - `GET /api/admin/dashboard` → that DTO; 403 for roleless users.

- [ ] **Step 1: Write failing dashboard tests**

```ts
// tests/dashboard.test.ts
it("counts approved, pending, confirmed registrations and all certificates", async () => {
  // assert four count calls with exact where clauses
});
it("scopes every count to a wing lead's wing", async () => {
  const data = await dashboardData(actorWingLead, mockDb);
  expect(data.cards[0].value).toBe(2);
  expect(data.chart).toEqual([{ name: "Web & Mobile Development", members: 2 }]);
});
it("returns a zero-value chart entry for a wing with no members", async () => { /* name with members: 0 */ });
it("denies a roleless user", async () => { /* GET /api/admin/dashboard → 403 */ });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd /home/shams/Projects/diu-sec-api && pnpm test tests/dashboard.test.ts`
Expected: FAIL with unresolved imports.

- [ ] **Step 3: Implement queries and route**

Port `dashboardScopes` exactly: WING_LEAD forces `member.wingPrefId`, `event.event.wingId`, and `wing.id` to `actor.wingId ?? ""`; all other roles use `{}`. Use `Promise.all` over `member.count({ status: "APPROVED", ...scope.member })`, `member.count({ status: "PENDING", ...scope.member })`, `registration.count({ status: "CONFIRMED", ...scope.event })`, `certificate.count({ where: scope.event })` (no status filter), `member.groupBy({ by: ["wingPrefId"], where: { status: "APPROVED", wingPrefId: { not: null }, ...scope.member } })`, and `wing.findMany({ where: scope.wing, orderBy: { name: "asc" } })`. Labels are exactly `Active members`, `Pending applications`, `Event registrations`, `Issued certificates`.

- [ ] **Step 4: Run the build gate**

Run: `cd /home/shams/Projects/diu-sec-api && pnpm test tests/dashboard.test.ts && pnpm test && pnpm lint && pnpm typecheck && pnpm build`
Expected: all exit 0.

---

### Task 6: Web foundation — router, API client, session and shells

**Files:**
- Create: `diu-sec-web/docs/design-system.md` (copy), `diu-sec-web/src/app/router.tsx`, `diu-sec-web/src/app/ProtectedRoute.tsx`, `diu-sec-web/src/shared/auth/use-session.ts`, `diu-sec-web/src/shared/contracts.ts`, `diu-sec-web/src/shared/shell/AdminShell.tsx`, `diu-sec-web/src/features/health/HealthPage.tsx`, `diu-sec-web/src/features/auth/AuthButtons.tsx`
- Modify: `diu-sec-web/src/App.tsx`, `diu-sec-web/src/shared/api/client.ts`, `diu-sec-web/src/shared/shell/PublicShell.tsx`, `diu-sec-web/e2e/health.spec.ts`
- Test: `diu-sec-web/tests/session.test.ts`, `diu-sec-web/e2e/rbac.spec.ts`

**Interfaces:**
- Consumes: `/api/auth/me`, `/api/auth/logout`, `/api/auth/google` from Task 2.
- Produces:
  - `ApiError` with `status`, `code`, `message`; `apiRequest<T>(path, init?)`, `apiPost<T>(path, body)`, existing `apiGet<T>` unchanged.
  - `SessionState = { kind: "loading" } | { kind: "ready"; user: SessionUser | null } | { kind: "error"; message: string }`; `useSession()` returning `{ state, refresh }`.
  - `ProtectedRoute({ children })` showing loading/denied states.
  - Routes `/`, `/health`, `/join`, `/admin`, `/admin/members`.

- [ ] **Step 1: Copy the design system and write failing session/client tests**

```ts
// tests/session.test.ts
it("maps 401 from /api/auth/me to a ready null user", async () => { /* fake fetch 401 */ });
it("refreshes role after sign-in", async () => { /* hook result.current.refresh() */ });
it("exposes API error status and code", async () => {
  await expect(apiPost("/api/members", {})).rejects.toMatchObject({ status: 400, code: "VALIDATION" });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd /home/shams/Projects/diu-sec-web && pnpm test tests/session.test.ts`
Expected: FAIL with unresolved imports.

- [ ] **Step 3: Implement API client and session hook**

Keep the existing `apiGet` fetch expression byte-for-byte. Add `apiRequest` with `credentials: "include"`, JSON body, `Content-Type: application/json`, and an `ApiError` parsed from `{ error: { code, message } }`. Add a tiny `useSyncExternalStore`-free hook using `useEffect` and `useState` with a mounted guard. `refresh()` refetches `/api/auth/me` and treats 401 as `{ user: null }`, not an error.

- [ ] **Step 4: Implement router and shells**

`App.tsx` renders `AppRouter` from `src/app/router.tsx`. `PublicShell` keeps the logo/footer and adds `Join` and `Admin` links; `Admin` appears only when `state.kind === "ready" && user?.role`. `AdminShell` reuses the same tokens, shows Dashboard/Members links and a Sign out button that POSTs then refreshes. `ProtectedRoute` shows a loading message, then a sign-in prompt with a link to `/api/auth/google` when `user?.role` is null. Use the copied design-system classes; do not add a component library.

- [ ] **Step 5: Move the health diagnostic and write the RBAC denial e2e**

```ts
// e2e/health.spec.ts
await page.goto("/health");
await expect(page.getByText(/api status: ok/i)).toBeVisible();
```

```ts
// e2e/rbac.spec.ts
test("unauthenticated visitor cannot see the admin dashboard", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByText(/sign in with your DIU account/i)).toBeVisible();
  await expect(page.getByText(/active members/i)).toHaveCount(0);
});
```

Run: `cd /home/shams/Projects/diu-sec-web && pnpm e2e`
Expected: RED before implementation, PASS after; the health spec must use `/health`.

- [ ] **Step 6: Run the build gate**

Run: `cd /home/shams/Projects/diu-sec-web && pnpm test && pnpm lint && pnpm typecheck && pnpm build && pnpm e2e`
Expected: all exit 0.

---

### Task 7: Web join flow and instant ID card

**Files:**
- Create: `diu-sec-web/src/features/membership/{JoinPage,MembershipForm,MemberIdCard}.tsx`
- Modify: `diu-sec-web/src/app/router.tsx`
- Test: `diu-sec-web/e2e/join.spec.ts`, `diu-sec-web/tests/member-card.test.ts`

**Interfaces:**
- Consumes: `POST /api/members`, `GET /api/wings`, `memberApplicationSchema` types via `src/shared/contracts.ts`, token from API response.
- Produces:
  - `/join` route with form and pending card preview.
  - `MemberIdCard({ member })` canvas preview with PNG download and PDF link.

- [ ] **Step 1: Write failing join e2e and card test**

```ts
// e2e/join.spec.ts
test("submits an application and shows a pending ID card", async ({ page }) => {
  await page.goto("/join");
  await page.getByLabel("Full name").fill("Test Student");
  const id = `${Math.floor(100 + Math.random() * 900)}-35-101`;
  await page.getByLabel("Student ID").fill(id);
  await page.getByLabel("DIU email").fill(`${id}@diu.edu.bd`);
  await page.getByRole("button", { name: /join/i }).click();
  await expect(page.getByText(/pending approval/i)).toBeVisible();
  await expect(page.getByRole("link", { name: /download pdf/i })).toBeVisible();
});
```

```ts
// tests/member-card.test.ts
it("uses the shared ID and email validators, not local regexes", () => {
  // read source files; assert no local /\d{3}-35-/ literal and import from shared/contracts
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd /home/shams/Projects/diu-sec-web && pnpm e2e e2e/join.spec.ts && pnpm test tests/member-card.test.ts`
Expected: RED because `/join` does not exist.

- [ ] **Step 3: Implement the join page and form**

`JoinPage` fetches `GET /api/wings` for the optional wing select and renders loading/empty/error states. `MembershipForm` uses native `<form>`, controlled fields, hidden `website` input with `tabIndex={-1}` and `aria-hidden="true"`, and posts JSON via `apiPost`. On success it stores `{ memberId, cardToken, member }` and renders `MemberIdCard`; on validation/duplicate/rate-limit errors it shows the API message in a polite live region. Do not duplicate ID/email regexes.

- [ ] **Step 4: Implement the canvas card**

`MemberIdCard` draws a 1000×600 card with blue brutalist styling, name, student ID, batch, wing, member number and a `PENDING APPROVAL` watermark. PNG download uses `canvas.toBlob` with filename `diu-sec-id-${studentId}.png`; PDF link points to `/api/members/${memberId}/card.pdf?token=${cardToken}`. Keep the canvas keyboard-accessible with a text alternative listing the same fields in `sr-only` text.

- [ ] **Step 5: Run the build gate**

Run: `cd /home/shams/Projects/diu-sec-web && pnpm e2e e2e/join.spec.ts && pnpm test && pnpm lint && pnpm typecheck && pnpm build`
Expected: all exit 0.

---

### Task 8: Web admin dashboard and member queue

**Files:**
- Create: `diu-sec-web/src/features/dashboard/{DashboardPage,WingDistributionChart}.tsx`, `diu-sec-web/src/features/members/AdminMembersPage.tsx`, `diu-sec-web/e2e/helpers.ts`
- Modify: `diu-sec-web/src/app/router.tsx`, `diu-sec-web/e2e/rbac.spec.ts`
- Test: `diu-sec-web/tests/dashboard-view.test.ts`, `diu-sec-web/e2e/admin-members.spec.ts`

**Interfaces:**
- Consumes: `GET /api/admin/dashboard`, `GET /api/admin/members`, `POST /api/admin/members/:id/review`, `GET /api/admin/members/export.csv`.
- Produces: `/admin` dashboard and `/admin/members` review queue behind `ProtectedRoute`.

- [ ] **Step 1: Write failing view and e2e tests**

```ts
// tests/dashboard-view.test.ts
it("renders an empty chart state when there are no wings", () => { /* no local data, pure view helper */ });
it("formats card labels from the API DTO", () => { /* exact four labels */ });
```

```ts
// e2e/admin-members.spec.ts
test("a seeded wing lead cannot approve another wing", async ({ page }) => {
  // set a signed session cookie using AUTH_SECRET and role WING_LEAD
  await page.goto("/admin/members");
  await expect(page.getByText(/web & mobile development/i)).toHaveCount(0);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Before the run, create `e2e/helpers.ts` exporting `signSessionCookie(user, secret)` with the exact base64url HMAC payload used by `src/shared/session.ts` in the API (`sub`, `email`, `name`, `id`, `role`, `wingId`, `iat`, `exp`). It reads `process.env.AUTH_SECRET` and throws when absent; CI must supply the same secret as the API.

Run: `cd /home/shams/Projects/diu-sec-web && pnpm test tests/dashboard-view.test.ts && pnpm e2e e2e/admin-members.spec.ts`
Expected: RED because admin routes/components do not exist.

- [ ] **Step 3: Implement the dashboard page**

`DashboardPage` fetches `/api/admin/dashboard` inside `ProtectedRoute`, shows skeleton loading, a retry button on error, and an empty message when `chart` has zero wings. Cards render the four labels and numeric values. `WingDistributionChart` is CSS-only (`div` widths computed as `members / max * 100%`) with accessible labels and reduced-motion transitions; no Recharts dependency.

- [ ] **Step 4: Implement the admin member queue**

`AdminMembersPage` fetches `/api/admin/members`, provides status filter selects, renders a table with loading/empty/error states, and enables Approve/Reject/Revoke/Reissue buttons only when the session role is `SUPER_ADMIN` or `GENERAL_SECRETARY`. Wing Leads see a read-only own-wing list. Each action POSTs to `/api/admin/members/:id/review`, refreshes the list, and shows the API error on failure. Export links to `/api/admin/members/export.csv`.

- [ ] **Step 5: Run the full two-repo verification**

Run:
```bash
cd /home/shams/Projects/diu-sec-api && pnpm lint && pnpm typecheck && pnpm test && pnpm build
cd /home/shams/Projects/diu-sec-web && pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm e2e
```
Expected: both chains exit 0; Playwright covers health, join, RBAC denial and wing-lead queue scope.

---

## Final Handoff

After Task 8, dispatch one fresh whole-branch reviewer over both uncommitted trees and the `DECISIONS.md` diff. Do not commit or push. If the reviewer reports Critical or Important findings, use the fix loop and re-review. Record deferred minors in `/home/shams/Projects/diu-sec/.superpowers/sdd/2026-11-28-auth-members-dashboard/progress.md`.
