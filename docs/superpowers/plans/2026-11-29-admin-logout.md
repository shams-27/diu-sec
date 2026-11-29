# Admin Sign-out Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add a visible "Sign out" control to every admin page in the SPA and the Next.js reference, with byte-identical presentation so the zero-diff visual gate still passes.

**Architecture:** The Express API already clears both cookies at `POST /api/auth/logout`; the web already has an unused `SignOutButton` that calls it. Wire that component into `AdminShell`; add the Auth.js equivalent as a server-action form in the reference admin layout; recapture baselines from the reference and re-run the SPA comparison.

**Tech Stack:** React 19 / React Router 7 / Vite (SPA), Next.js 16 + Auth.js v5 (reference), Express 5 (API), Playwright 1.65.1, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-admin-logout-design.md`

## Global Constraints

- Zero visual diff: Playwright `threshold: 0`, `maxDiffPixelRatio: 0`, 80 baselines at 360×740 and 1440×900.
- No new dependencies; no new API endpoint; no RBAC or audit-log change.
- Button label is exactly `Sign out`; header order is role badge, "View site", "Sign out".
- Both buttons use this exact class string: `border-2 border-foreground bg-card px-4 py-2 font-mono text-sm font-semibold uppercase tracking-wide text-foreground hover:bg-muted disabled:opacity-60`.
- Reference Auth.js redirect is `signOut({ redirectTo: "/" })`.
- Commits are concise; each repo commits its own changes. Local rehearsal only — no production host or database.

## Review Focus

- Cookie really cleared: after clicking, `/admin` must show the DIU sign-in prompt and not the dashboard — Task 1 e2e test.
- Failed logout POST must be honest: the cookie is HttpOnly, so a failed POST cannot clear it client-side; show an alert and remain signed in — Task 1 failure-path e2e test.
- Sign-out must not leak into the public header — Task 1 public-page assertion.
- Reference markup must match the SPA exactly (class string, label, placement) — Task 2 structural test plus Task 4 visual gate.
- Stale seeded data or server clock must not poison baselines — Task 4 reseed/fake-clock steps.

---

### Task 1: Wire the SPA sign-out button

**Files:**
- Modify: `diu-sec-web/src/shared/shell/AdminShell.tsx`, `diu-sec-web/src/features/auth/AuthButtons.tsx`
- Test: `diu-sec-web/e2e/rbac.spec.ts`

**Interfaces:**
- Consumes: `SignOutButton` from `src/features/auth/AuthButtons.tsx` (already implemented; POSTs `/api/auth/logout`, refreshes session, reloads).
- Produces: a "Sign out" button in the admin header; no export changes.

- [x] **Step 1: Write the failing e2e tests**

Add to `e2e/rbac.spec.ts`: imports `{ expect, test }` already present, plus `SESSION_COOKIE, signSessionCookie, authSecret` from `./helpers`. Add:

```ts
test("signed-in admin can sign out from the admin header", async ({ page }) => {
  const value = signSessionCookie(
    { email: "president@diu.edu.bd", name: "DIU SEC President", role: "SUPER_ADMIN" },
    authSecret(),
  );
  await page.context().addCookies([{ name: SESSION_COOKIE, value, url: "/" }]);
  await page.goto("/admin");
  await expect(page.getByText(/active members/i)).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText(/sign in with your DIU account/i)).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByText(/sign in with your DIU account/i)).toBeVisible();
});

test("a failed logout POST shows an error instead of pretending to sign out", async ({ page }) => {
  const value = signSessionCookie({ email: "president@diu.edu.bd", role: "SUPER_ADMIN" }, authSecret());
  await page.context().addCookies([{ name: SESSION_COOKIE, value, url: "/" }]);
  await page.route("**/api/auth/logout", (route) => route.abort());
  await page.goto("/admin");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("alert")).toContainText(/could not sign out/i);
  await expect(page.getByText(/active members/i)).toBeVisible();
});

test("the public header has no sign-out control", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
});
```

- [x] **Step 2: Verify the tests fail**

Run (from `diu-sec-web`, with the API's `AUTH_SECRET` loaded): `set -a; . ../diu-sec-api/.env; set +a; pnpm e2e --project=chromium --grep "sign out|public header"`.
Expected: the first two tests fail on the missing "Sign out" button; the public-header test passes.

- [x] **Step 3: Wire the existing component**

In `src/shared/shell/AdminShell.tsx`, import `SignOutButton` from `../features/auth/AuthButtons` and render `<SignOutButton />` immediately after the existing "View site" `Link` in the header's right-hand cluster.

In `src/features/auth/AuthButtons.tsx`, add an `error` state to `SignOutButton`; on a failed `apiPost`, set `Could not sign out. Please try again.`, reset `busy`, and return without `refresh()`/`reload()`. Render the message in `<p role="alert" className="mt-2 text-sm text-destructive">` next to the button. Keep the success path byte-for-byte unchanged.

- [x] **Step 4: Verify the tests pass**

Run the Step 2 command again. Expected: 3 passed, 0 failed.

- [x] **Step 5: Run the web gates and commit**

Run `pnpm lint && pnpm typecheck && pnpm test`. Then `git add src/shared/shell/AdminShell.tsx src/features/auth/AuthButtons.tsx e2e/rbac.spec.ts && git commit -m "feat(admin): add sign-out to admin header"`.

### Task 2: Add the reference sign-out control and decision log

**Files:**
- Create: `tests/admin-signout.test.ts`
- Modify: `src/app/admin/layout.tsx`, `docs/DECISIONS.md`

**Interfaces:**
- Consumes: `signOut` exported from `src/backend/shared/auth.ts`.
- Produces: a server-action form button with the same label, class string, and header position as Task 1's button.

- [x] **Step 1: Write the failing structural test**

```ts
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const layout = readFileSync(path.join(process.cwd(), "src/app/admin/layout.tsx"), "utf8");

describe("admin sign-out", () => {
  it("redirects to the public site after Auth.js sign-out", () => {
    expect(layout).toMatch(/signOut\(\{\s*redirectTo:\s*"\/"\s*\}\)/);
  });

  it("renders the same sign-out button classes as the SPA", () => {
    expect(layout).toMatch(/Sign out/);
    expect(layout).toContain(
      "border-2 border-foreground bg-card px-4 py-2 font-mono text-sm font-semibold uppercase tracking-wide text-foreground hover:bg-muted disabled:opacity-60",
    );
  });
});
```

- [x] **Step 2: Verify the test fails**

Run `pnpm test tests/admin-signout.test.ts`. Expected: both assertions fail against the current layout.

- [x] **Step 3: Add the button**

In `src/app/admin/layout.tsx`, change the auth import to `{ auth, signOut }` and add after the "View site" link:

```tsx
<form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}>
  <button type="submit" className="border-2 border-foreground bg-card px-4 py-2 font-mono text-sm font-semibold uppercase tracking-wide text-foreground hover:bg-muted disabled:opacity-60">
    Sign out
  </button>
</form>
```

- [x] **Step 4: Verify the test passes**

Run `pnpm test tests/admin-signout.test.ts`. Expected: 2 passed.

- [x] **Step 5: Log the decision and commit**

Append to `docs/DECISIONS.md` as row 142: the header sign-out control is added to both apps with identical markup to keep zero-diff parity; it supersedes decision #90 only for this control. Commit with `git add src/app/admin/layout.tsx tests/admin-signout.test.ts docs/DECISIONS.md && git commit -m "feat(admin): add sign-out to reference admin header"`.

### Task 3: Recapture baselines and verify parity and gates

**Files:**
- Regenerate all 80 files in `diu-sec-web/e2e/visual.spec.ts-snapshots/`

**Interfaces:**
- Consumes: both apps' sign-out buttons from Tasks 1 and 2.
- Produces: refreshed zero-diff baselines and fresh gate results.

- [x] **Step 1: Restore clean demo state**

In `diu-sec-api`, run `set -a; . ./.env; set +a; SEED_DEMO=true pnpm prisma:seed`. Expected: "Seed complete". Copy any API `public/uploads` files missing from the reference `public/uploads` (decision #139).

- [x] **Step 2: Restart API and reference with the shared fake clock**

Restart the API on `:4000` and the reference Next app on `:3003` with `VISUAL_FIXED_TIME=2026-11-29T12:00:00Z` and `NODE_OPTIONS="--require /home/shams/Projects/diu-sec-web/e2e/fake-now.cjs"` (decision #139). Confirm `curl http://localhost/api/health` returns 200.

- [x] **Step 3: Recapture reference baselines**

From `diu-sec-web`, run `VISUAL_BASE_URL=http://localhost:3003 ADMIN_EMAIL=president@diu.edu.bd pnpm e2e --project=visual --update-snapshots`. Expected: 80 passed, all snapshots rewritten with the new header.

- [x] **Step 4: Run the SPA zero-diff gate**

From `diu-sec-web`, run `ADMIN_EMAIL=president@diu.edu.bd pnpm e2e --project=visual`. Expected: 80 passed, 0 pixel differences at `threshold: 0`.

- [x] **Step 5: Run full gates and commit baselines**

Run `pnpm test && pnpm lint && pnpm typecheck && pnpm e2e --project=chromium` in `diu-sec-web` and `pnpm test && pnpm lint && pnpm typecheck && pnpm build` in both `diu-sec` and `diu-sec-api`. Restart the API on `:4000` without the fake clock for the live rehearsal. Commit the regenerated baselines in `diu-sec-web` with `git add e2e/visual.spec.ts-snapshots && git commit -m "test(visual): recapture baselines with admin sign-out"`.
