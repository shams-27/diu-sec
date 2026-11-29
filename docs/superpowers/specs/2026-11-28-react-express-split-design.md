# React + Express two-repository split — design

## Intent

The client requires the platform to be delivered as two separate repositories with a fixed stack: **vanilla React** for the frontend and **Express.js** for the backend. This replaces the current single Next.js 16 App Router deployment. This document is the authority for that rewrite; the existing repo stays untouched as the reference until parity is reached.

## Why

- Client mandate, not a technical optimisation.
- Separate ownership and release cadence for UI and API work.
- Backend becomes usable by future clients (mobile app, kiosk check-in, external certificate verifier) without exposing Next.js internals.

## Goals

- Two top-level Git repos: `diu-sec-web` (Vite + React + TypeScript) and `diu-sec-api` (Express + TypeScript + Prisma).
- Preserve all 14 public modules (01–14) and 12 admin modules (A-01…A-12) from `docs/requirements/`.
- Preserve the correctness rules: single validator source, server-side RBAC, append-only audit, transactional seat allocation, unique non-sequential certificate IDs, rate limits, honeypots.
- Preserve the visual system: Tailwind 4 tokens, brutalist layer, blue palette, Bebas Neue / Source Sans 3 / Geist Mono, ≥360px responsive, keyboard access, reduced motion.
- One explicit HTTP boundary; frontend never imports Prisma, backend never imports React.

## Non-goals

- No mobile app, no microservices, no Kubernetes, no multi-instance high-availability design.
- No change to the PostgreSQL schema except what the new runtime requires; migrations and audit triggers carry over unchanged.
- No deletion or rewrite of this repository until the new stack has parity.

## Anti-goals

- Do not duplicate regexes in both repos.
- Do not hide permission checks in the SPA; every mutation is authorised on the server.
- Do not lose the audit trail during migration; no DELETE/TRUNCATE paths.
- Do not introduce an API that returns raw Prisma objects without an explicit DTO.

## Constraints

- Stack change must be logged in `docs/DECISIONS.md` (AGENTS.md stack rule).
- New dependencies must be logged with a reason; preferred baseline is Node `crypto`, global `fetch`, Express, Prisma, Zod, React, React Router, Tailwind, Vitest, Playwright.
- `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `NEXT_PUBLIC_SITE_URL` (renamed `PUBLIC_SITE_URL`), `SUPER_ADMIN_EMAIL`, `SEED_DEMO` move to the API repo; the web repo only gets `VITE_API_URL`.
- Reverse proxy must overwrite `x-forwarded-for`; shared Postgres `RateLimitBucket` remains the counter.
- Uploads stay on a local volume mounted at `diu-sec-api/uploads` and served at `/uploads`; single-instance self-hosting only.

## Approaches

1. **Full rewrite, preserve domain core (chosen)** — two new repos; carry over schema, migrations, validators, RBAC, audit, storage, PDF/QR logic; rewrite pages and server actions as REST controllers. Directly satisfies the client; highest effort.
2. API-first incremental — extract Express API first and keep Next temporarily; safer for a live site but delays the vanilla React requirement.
3. Two repos sharing one runtime via a private package — rejected: source control only, not the requested stack.

## Architecture

```text
diu-sec-web (Vite/React SPA) ──fetch /api──▶ diu-sec-api (Express)
        │                                      │
   nginx/CDN static                      Prisma + Postgres
                                         /uploads volume
```

### Repo 1 — `diu-sec-api`

```text
diu-sec-api/
├─ src/
│  ├─ app.ts, server.ts, config/env.ts
│  ├─ shared/
│  │  ├─ db.ts, auth.ts, session.ts, rbac.ts, require-user.ts
│  │  ├─ audit.ts, validators.ts, errors.ts, storage.ts
│  │  ├─ rate-limit.ts, async-route.ts
│  ├─ features/
│  │  ├─ auth/ members/ committee/ wings/ events/ certificates/
│  │  ├─ magazine/ projects/ hall-of-fame/ notices/ resources/
│  │  ├─ sponsors/ gallery/ contact/ home/ dashboard/
│  │  └─ <each>: router.ts, service.ts, queries.ts, schema.ts where needed
│  ├─ packages/contracts/
│  │  ├─ src/validators.ts   # ONLY regex/Zod source
│  │  ├─ src/dto.ts, src/permissions.ts, package.json
│  └─ types/express.d.ts
├─ prisma/{schema.prisma,migrations/,sql/audit_append_only.sql,seed.ts}
├─ tests/, e2e/, uploads/ (gitignored)
├─ .env.example, package.json, tsconfig.json, eslint.config.mjs, vitest.config.mts
└─ README.md, AGENTS.md, docs/DECISIONS.md
```

`src/shared/validators.ts` re-exports `@diu-sec/contracts` so backend imports keep a single path and there is still one regex definition.

### Repo 2 — `diu-sec-web`

```text
diu-sec-web/
├─ index.html, vite.config.ts (dev proxy /api → :4000)
├─ src/
│  ├─ main.tsx, App.tsx, app/{router.tsx,ProtectedRoute.tsx}
│  ├─ shared/
│  │  ├─ ui/, shell/, form/
│  │  ├─ api/client.ts        # fetch wrapper, credentials: include, error mapping
│  │  ├─ auth/use-session.ts, contracts.ts
│  ├─ features/
│  │  ├─ home/, committee/, wings/, membership/, events/, certificates/
│  │  ├─ magazine/, projects/, hall-of-fame/, notices/, resources/
│  │  ├─ sponsors/, gallery/, contact/, dashboard/, access/, auth/
│  └─ styles/globals.css
├─ public/{sec_logo.png,favicon.ico}
├─ e2e/, .env.example (VITE_API_URL only)
├─ package.json, tsconfig.json, eslint.config.mjs, vitest.config.mts, components.json
└─ README.md, AGENTS.md, docs/design-system.md, docs/DECISIONS.md
```

The frontend consumes only `@diu-sec/contracts` and `shared/api/client.ts`.

## HTTP surface

- Auth: `GET /api/auth/google`, `GET /api/auth/callback`, `POST /api/auth/logout`, `GET /api/auth/me`.
- Public reads: `/api/home/highlights`, `/api/committee`, `/api/wings`, `/api/events`, `/api/magazine`, `/api/hall-of-fame`, `/api/projects`, `/api/notices`, `/api/resources`, `/api/sponsors`, `/api/gallery`, `/api/faq`, `/api/verify`, `/api/certificates/:certId/pdf`.
- Public mutations: `POST /api/members`, `POST /api/events/:slug/registrations`, `POST /api/contact` — all rate-limited; honeypot on members and contact.
- Admin: `/api/admin/dashboard`, `/members`, `/committee`, `/wings`, `/events`, `/certificates`, `/magazine`, `/projects`, `/hall-of-fame`, `/notices`, `/resources`, `/sponsors`, `/gallery`, `/access`, `/audit` — every route authenticated and authorised via `can()`.
- Every mutation: authenticate → authorize → Zod validate → write (transaction when multi-step) → `writeAudit()`.

## Key runtime decisions (builder calls, recorded here)

- Google OAuth uses raw `fetch` to Google's token/userinfo endpoints; no Passport/Arctic dependency.
- Session is an HMAC-signed JWT in an httpOnly `SameSite=Lax` cookie, built with Node `crypto`; role and `wingId` are re-read from `User` on every request (preserves decision #16).
- Multipart uploads use `multer` (new dependency, logged) and validate MIME/size with shared validators.
- Data fetching in the SPA uses native `fetch` plus a small `useApi` hook; no TanStack Query unless a later review justifies it.
- Certificate and ID-card PDFs are generated in the API using `pdf-lib` + `qrcode`; the SPA previews the card on canvas and downloads via API.
- Contract package is published to GitHub Packages; both repos pin it by version.

## Testing and deployment

- API repo: Vitest unit tests + an e2e suite that starts Express on an ephemeral port and uses `fetch`.
- Web repo: Vitest component/unit tests + Playwright against `vite preview` with the API running; rewrite the four required flows (join, registration + check-in, cert issue + verify, RBAC denial).
- Deployment: nginx serves `dist/` and proxies `/api` and `/uploads` to Express; one Postgres instance, one upload volume. Update `docs/deployment.md` in each repo.

## Size and sequence

**Project-sized.** Work in this order, with parity checked after each step:

1. Bootstrap both repos, contract package, configs, CI scripts.
2. API: auth, RBAC, audit, members, dashboard. Web: shell, router, session, join + ID card.
3. API + web: committee, wings, events/check-in, certificates/verify.
4. API + web: magazine, projects, hall of fame, notices.
5. API + web: resources, sponsors, gallery, FAQ/contact.
6. Admin parity for A-01…A-12, then hardening (rate limits, honeypots, a11y, e2e, deployment docs).

## Decisions from the partner

1. **Cutover data** — the new Express API uses the **same Postgres database and upload volume** as the live Next app during migration. Writes to the old app are frozen at switchover; there is no separate database or one-time copy phase.
2. **Existing QR links and bookmarks** — preserve the current public origin and `/verify/<certId>` path. If the production origin changes, add redirects from the old origin.
3. **SEO** — approve build-time prerendering for public routes so the README's SEO/OG requirement stays in scope; the new dependency is logged in `DECISIONS.md`.
4. **Google OAuth** — register the new `/api/auth/callback` redirect URI in the Google console before cutover and keep the old URI until parity.
5. **Repo creation** — start with local `git init` in two sibling folders, copy only the needed source/docs/assets, do not copy Git history, and add remotes later.

## Additional calls made by the designer

- `@diu-sec/contracts` source lives in the API repo at `src/packages/contracts`; the published artifact comes from there and both repos consume it via GitHub Packages. This keeps one regex definition.
- Existing Auth.js cookies are **not** migrated; admins sign in again after cutover. The new HMAC cookie is intentionally incompatible.

## Left to the builder

- Exact route-by-route DTOs, error codes and status mappings.
- File-by-file migration checklist from the current `src/frontend`, `src/backend`, `prisma` and tests.
- CI workflow details after repo hosting is known.
