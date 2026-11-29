# React + Express Bootstrap Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create the two local repositories, shared contract package and a runnable health-check vertical slice proving the React frontend can call the Express API.

**Architecture:** `diu-sec-api` owns Express, Prisma, validators and REST routes. `diu-sec-web` owns Vite/React, Tailwind and the UI shell. The web app consumes `@diu-sec/contracts` from the API repo via a local `file:` dependency during bootstrap; it will be repointed to GitHub Packages when registry access is provided. Auth, module parity and SEO prerendering belong to later plans.

**Tech Stack:** Express + TypeScript + Prisma + Zod + Vitest; Vite + React 19 + React Router + Tailwind 4 + Playwright; pnpm.

**Spec:** `docs/superpowers/specs/2026-11-28-react-express-split-design.md`

## Global Constraints

- Work locally in sibling folders `../diu-sec-api` and `../diu-sec-web`; add Git remotes later.
- Do not copy `.env`, `node_modules`, `.next`, `test-results` or Git history from this repo.
- Do not commit or push; the partner owns integration.
- Single source of regex/Zod rules: `diu-sec-api/src/packages/contracts/src/validators.ts`.
- Frontend never imports Prisma or backend runtime code; backend never imports React.
- All new dependencies are logged in `docs/DECISIONS.md` in this repo before or with the work.
- Preserve the existing database schema and uploads by copying `prisma/` unchanged; no data migration in this plan.

## Scope Check

The full design describes six subsystems. This plan covers **bootstrap + one health-check vertical slice** only. Auth, each module group, admin parity and hardening get separate plans.

## Review Focus

- Missing repo scaffold — API test asserts `package.json`, `tsconfig.json`, `prisma/schema.prisma` and the contracts package exist.
- Contract duplication — API test asserts `src/shared/validators.ts` is a re-export and no regex literals exist elsewhere in `src/`.
- Frontend/backend leakage — tests assert no `@prisma/client` in web source and no `react` import in API source.
- Broken boundary — Playwright asserts the rendered home page shows the real API health response from Express.
- Secret leakage — verification checks no `.env` was copied and `.env.example` contains placeholders only.

---

### Task 1: Bootstrap `diu-sec-api`

**Files:**
- Create: `../diu-sec-api/` (local Git repo, package/config, Prisma copy, contracts package, health route, tests)
- Modify: `docs/DECISIONS.md` in this repo (append dependency/decision rows)

**Interfaces:**
- Consumes: `prisma/{schema.prisma,migrations/,sql/}` and `src/backend/shared/validators.ts` from this repo.
- Produces: `GET /api/health` returning `{ status: "ok" }`; `@diu-sec/contracts` package exporting `validators`, `dto` and `permissions`.

- [ ] **Step 1: Create the local repo skeleton**

```bash
mkdir -p ../diu-sec-api
cd ../diu-sec-api
git init
mkdir -p src/{config,shared,features/health,packages/contracts/src,types} tests prisma
cp -a /home/shams/Projects/diu-sec/prisma/schema.prisma prisma/
cp -a /home/shams/Projects/diu-sec/prisma/migrations prisma/
cp -a /home/shams/Projects/diu-sec/prisma/sql prisma/
```

Do not copy `.env`, seed outputs or Git history.

- [ ] **Step 2: Write the failing API test**

Create `tests/bootstrap.test.ts`:

```ts
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`],
  );

describe("api bootstrap", () => {
  it("has the required files", () => {
    for (const path of [
      "package.json",
      "tsconfig.json",
      "prisma/schema.prisma",
      "src/app.ts",
      "src/server.ts",
      "src/packages/contracts/src/validators.ts",
      "src/shared/validators.ts",
    ]) {
      expect(existsSync(path), path).toBe(true);
    }
  });

  it("keeps validators in one source", () => {
    const shared = readFileSync("src/shared/validators.ts", "utf8");
    expect(shared).toContain("@diu-sec/contracts");
    for (const file of walk("src").filter((file) => file.endsWith(".ts"))) {
      if (file === "src/packages/contracts/src/validators.ts") continue;
      expect(readFileSync(file, "utf8"), file).not.toMatch(/\^\\d\{3\}-35-/);
    }
  });

  it("keeps React out of the API", () => {
    for (const file of walk("src").filter((file) => file.endsWith(".ts"))) {
      expect(readFileSync(file, "utf8"), file).not.toContain('from "react"');
    }
  });
});
```

- [ ] **Step 3: Run the failing test**

Run in `../diu-sec-api`: `pnpm test`

Expected: FAIL because files do not exist yet.

- [ ] **Step 4: Implement the API package and health route**

Create `package.json` with scripts `dev` (`tsx watch src/server.ts`), `build` (`tsc`), `start` (`node dist/server.js`), `lint`, `typecheck`, `test` (`vitest run`), and `prisma generate/seed`; dependencies `express`, `@prisma/client`, `zod`, `pdf-lib`, `qrcode`; dev dependencies `typescript`, `tsx`, `vitest`, `eslint`, `prisma`, `@types/node`, `@types/express`.

Create `tsconfig.json` (strict, `module: NodeNext`, `outDir: dist`), `eslint.config.mjs`, `vitest.config.mts`, `.env.example` with `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `PUBLIC_SITE_URL`, `SUPER_ADMIN_EMAIL`, `SEED_DEMO`, and a gitignored `uploads/` directory.

Copy the current `src/backend/shared/validators.ts` to `src/packages/contracts/src/validators.ts`; add `src/packages/contracts/src/{dto.ts,permissions.ts,index.ts}` re-exporting it, a `package.json` named `@diu-sec/contracts`, and a `tsconfig.json` that emits `dist/`. Add `src/shared/validators.ts` as a one-line re-export from `@diu-sec/contracts`.

Implement `createApp(): Express` in `src/app.ts` with `express.json()` and a `GET /api/health` route returning `{ status: "ok" }`; `src/server.ts` calls `createApp().listen(process.env.PORT ?? 4000)`.

- [ ] **Step 5: Run the API test**

Run in `../diu-sec-api`: `pnpm install && pnpm prisma generate && pnpm test && pnpm typecheck`

Expected: PASS.

- [ ] **Step 6: Add the health endpoint test**

Create `tests/health.test.ts` that starts `createApp()` on port 0 with `app.listen(0)`, fetches `/api/health`, and asserts status 200 and `{ status: "ok" }`. Run `pnpm test tests/health.test.ts`; expected PASS.

- [ ] **Step 7: Log the decisions**

Append to this repo's `docs/DECISIONS.md`: stack change to React + Express, new local `file:` contract dependency for bootstrap, new `@types/express` dev dependency, and preserved single-validator-source rule.

---

### Task 2: Bootstrap `diu-sec-web`

**Files:**
- Create: `../diu-sec-web/` (local Git repo, Vite/React app, API client, shell, home page, tests)
- Modify: `docs/DECISIONS.md` (React Router and Tailwind Vite plugin dependencies)

**Interfaces:**
- Consumes: `GET /api/health` from Task 1 and `@diu-sec/contracts` from Task 1.
- Produces: `src/shared/api/client.ts` with `apiGet<T>(path): Promise<T>`; `App` rendering `/` with API status.

- [ ] **Step 1: Create the local repo skeleton**

```bash
mkdir -p ../diu-sec-web
cd ../diu-sec-web
git init
mkdir -p src/{app,shared/{api,shell,ui},features/home,styles} public e2e
cp /home/shams/Projects/diu-sec/public/sec_logo.png public/
cp /home/shams/Projects/diu-sec/src/app/favicon.ico public/
cp /home/shams/Projects/diu-sec/src/app/globals.css src/styles/globals.css
```

Do not copy `.env`, `node_modules` or Git history.

- [ ] **Step 2: Write the failing web test**

Create `tests/bootstrap.test.ts`:

```ts
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`],
  );

describe("web bootstrap", () => {
  it("has the required files", () => {
    for (const path of [
      "index.html",
      "vite.config.ts",
      "package.json",
      "src/main.tsx",
      "src/App.tsx",
      "src/shared/api/client.ts",
      "src/features/home/HomePage.tsx",
    ]) {
      expect(existsSync(path), path).toBe(true);
    }
  });

  it("keeps Prisma out of the frontend", () => {
    for (const file of walk("src").filter((file) => /\.(ts|tsx)$/.test(file))) {
      expect(readFileSync(file, "utf8"), file).not.toContain("@prisma/client");
    }
  });
});
```

- [ ] **Step 3: Run the failing test**

Run in `../diu-sec-web`: `pnpm test`

Expected: FAIL because files do not exist yet.

- [ ] **Step 4: Implement the Vite/React app**

Create `package.json` with scripts `dev` (`vite`), `build` (`tsc -b && vite build`), `preview`, `lint`, `typecheck`, `test` (`vitest run`), `e2e` (`playwright test`); dependencies `react`, `react-dom`, `react-router-dom`, `@diu-sec/contracts` as `"file:../diu-sec-api/src/packages/contracts"`, `lucide-react`, `class-variance-authority`; dev dependencies `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, `typescript`, `vitest`, `eslint`, `@types/react`, `@types/react-dom`, `@playwright/test`.

Create `index.html`, `vite.config.ts` (React plugin, Tailwind plugin, `/api` proxy to `http://localhost:4000`), `tsconfig.json`, `eslint.config.mjs`, `vitest.config.mts`, `.env.example` with `VITE_API_URL=http://localhost:4000`.

Implement `apiGet<T>(path: string): Promise<T>` in `src/shared/api/client.ts` using `fetch(`${import.meta.env.VITE_API_URL ?? ""}${path}`, { credentials: "include" })` and throwing on non-2xx. Implement `App.tsx` with a React Router root route rendering `<HomePage />`; `HomePage.tsx` calls `apiGet<{ status: string }>("/api/health")` and renders the status with loading/error states. Add a minimal public shell using the copied logo and globals.

- [ ] **Step 5: Run the web test**

Run in `../diu-sec-web`: `pnpm install && pnpm test && pnpm typecheck`

Expected: PASS.

- [ ] **Step 6: Log the decisions**

Append to this repo's `docs/DECISIONS.md`: React Router, Tailwind Vite plugin and local `file:` contract dependency for bootstrap.

---

### Task 3: Verify the cross-repo boundary

**Files:**
- Create: `../diu-sec-web/e2e/health.spec.ts`
- Create: `../diu-sec-web/playwright.config.ts`
- Modify: both new repos' READMEs with local dev instructions

**Interfaces:**
- Consumes: Task 1 `GET /api/health` and Task 2 `HomePage`.
- Produces: one Playwright e2e proving the SPA renders the real API response.

- [ ] **Step 1: Write the failing e2e**

Create `e2e/health.spec.ts` in the web repo:

```ts
import { expect, test } from "@playwright/test";

test("renders the API health response", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/api status: ok/i)).toBeVisible();
});
```

- [ ] **Step 2: Run the failing e2e**

Run in `../diu-sec-web`: `pnpm e2e`

Expected: FAIL because the API server is not started by the config yet.

- [ ] **Step 3: Configure both servers**

In `playwright.config.ts`, set `webServer` to an array: API repo `pnpm dev` with URL `http://localhost:4000/api/health`, and web repo `pnpm dev --port 5173` with URL `http://localhost:5173`. Set `baseURL` to `http://localhost:5173`.

- [ ] **Step 4: Run the e2e**

Run in `../diu-sec-web`: `pnpm e2e`

Expected: PASS; the React page shows the real Express health response.

- [ ] **Step 5: Final verification and ledger**

Run in both repos: `pnpm lint && pnpm typecheck && pnpm test && pnpm e2e` (API has no e2e yet; skip that command there). Append completion evidence to the execution ledger; do not commit.
