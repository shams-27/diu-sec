# Remove Playwright E2E from Both Repos — Design

Status: approved 2026-11-30. Size: small change.

## Intent and why

The partner reports Playwright consumes too much system resource and wants it out of the repository if nothing breaks. The heavy parts are ~20 MB of baseline PNGs in `diu-sec-web/e2e/` and a 700 MB Chromium cache in `~/.cache/ms-playwright` (outside git). E2E never runs under `pnpm test` — it is a separate opt-in script — so removing it does not affect the running site or the unit-test gates.

## Goals

- Delete every tracked Playwright spec, helper, harness and visual baseline from `diu-sec-web` and `diu-sec`.
- Remove the `e2e` script, `@playwright/test` dependency and lockfile entries from both repos.
- Keep lint, typecheck, unit tests, build and the live `http://localhost` rehearsal working.
- Record the lost verification explicitly so nobody assumes the gates still exist.

## Non-goals

- Do not touch the 178 web / 183 reference / 382 API Vitest tests, app source, or the rehearsal servers.
- Do not delete `~/.cache/ms-playwright` (outside the repos; separate operator action).
- Do not rewrite historical specs/plans that mention e2e; add a new decision instead.

## Approaches considered

1. **Remove all Playwright e2e (chosen).** Meets the request completely; loses the 16 functional flow specs and the 80-baseline zero-diff cutover gate.
2. **Remove only the visual suite and its 20 MB baselines.** Keeps functional flow coverage but still leaves Playwright installed and the browser cache in use; does not fully meet the request.
3. **Keep everything, simply stop running it locally.** Zero risk but zero repo savings; rejects the stated goal.

## Change outline

`diu-sec-web`: delete `e2e/` and `playwright.config.ts`; drop the `e2e` script and `@playwright/test` from `package.json`; refresh `pnpm-lock.yaml`; remove `e2e` and `playwright.config.ts` from `tsconfig.json` includes and `eslint.config.mjs` file set; remove the `pnpm e2e` line from `README.md`.

`diu-sec`: delete `e2e/` (including `print-admin-cookie.mjs`) and `playwright.config.ts`; drop the script and dependency; refresh `pnpm-lock.yaml`; remove e2e references from live docs (`README.md`, `AGENTS.md`, `docs/deployment.md`). Historical specs/plans stay as written.

`docs/DECISIONS.md`: add one row superseding decisions #132–140 and #144 for e2e removal, naming the manual exit required before any production cutover.

## Verification

After deletion, run `pnpm install`, then `pnpm lint && pnpm typecheck && pnpm test && pnpm build` in web and reference, and `pnpm lint && pnpm typecheck && pnpm test && pnpm build` in the untouched API. Confirm `pnpm e2e` is gone and `curl http://localhost/` and `http://localhost/api/health` still return 200. All three trees clean afterwards; one concise commit per repo.

## Risk / manual exit

No automated browser verification remains: join, registration/check-in, certificate issue/verify, RBAC denial, sign-out, 360px layout and pixel parity become manual checks. Before production cutover, either reintroduce the harness or have a human compare both apps at 360×740 and 1440×900 and exercise those flows. This is recorded in `DECISIONS.md`, not left implicit.
