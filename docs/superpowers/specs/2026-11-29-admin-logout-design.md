# Admin sign-out design (2026-11-29)

## Intent
The admin shell has a role badge and a "View site" link but no way to end a session from the UI. Add a visible sign-out control to every admin page. The API already exposes `POST /api/auth/logout`; the SPA already has an unused `SignOutButton` calling it. Only the wiring and the reference app's equivalent are missing.

## Approaches
1. **Header button in both apps** (chosen): add the control to the SPA `AdminShell` header and to the reference `admin/layout.tsx` header with identical markup/classes, then recapture the 80 zero-diff baselines. Visible everywhere; preserves parity at the cost of a small change to the otherwise untouched reference app (supersedes decision #90 for this control only).
2. Sidebar footer in both apps: same two-app work, less prominent.
3. SPA-only header button: smallest diff, but breaks the zero-diff visual gate until cutover and redefines baselines.

## Goals / non-goals
- Goal: one click clears the session and returns the user to the public site / admin sign-in gate.
- Non-goal: new auth endpoint, custom login/logout page, audit entry for logout (it clears cookies only; no data mutation), or any change to RBAC.
- Anti-goal: any visual drift between the reference and the SPA.

## Constraints
- Exact visual parity: `threshold: 0`, `maxDiffPixelRatio: 0`; all 17 admin routes at 360×740 and 1440×900.
- Keep the existing design tokens and brutalist admin styling; no new dependencies.
- API logout already clears both session and OAuth-state cookies; reuse it unchanged.
- Reference Auth.js v5 already exports `signOut`; call it from a server action with `redirectTo: "/"`.

## Implementation
- `diu-sec-web/src/shared/shell/AdminShell.tsx`: import the existing `SignOutButton`, render it in the header's right-hand cluster after "View site".
- `diu-sec-web/src/features/auth/AuthButtons.tsx`: keep success behavior. Its failure path currently swallows a failed logout POST and reloads while the HttpOnly cookie is still present, so show an inline `Could not sign out. Please try again.` alert and stay on the admin page instead. This is the builder's call within the approved design; the error state is outside the visual baselines.
- `diu-sec/src/app/admin/layout.tsx`: import `signOut`, add an inline server-action form with a button using the same class string as `SignOutButton`, in the same position.
- `diu-sec-web/e2e/rbac.spec.ts`: add a browser test that injects a signed session cookie, clicks "Sign out", and asserts the admin sign-in prompt appears (proves the cookie is cleared end to end).
- `docs/DECISIONS.md`: append the parity decision (new row, supersedes #90 only for this UI).

## Verification
1. Reseed the demo DB to remove rehearsal artifacts, then recapture reference baselines with the fake-clock procedure from decision #139.
2. Run the SPA visual gate and require 80/80 zero-diff.
3. Run `pnpm test && pnpm lint && pnpm typecheck && pnpm build` in both apps and the web/RBAC e2e suite.
4. Confirm sign-out works through `http://localhost` for the seeded super admin.

## Left to the builder
Exact button label ("Sign out") and placement are fixed above; no further product decisions are open.
