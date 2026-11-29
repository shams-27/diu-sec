# DIU SEC Platform — Frontend/Backend Separation Proposal

**Prepared for:** DIU SEC client  
**Date:** 28 November 2026  
**Status:** For client approval

---

## 1. Summary

We propose rebuilding the DIU SEC platform as **two independent repositories** with the requested stack:

| Repository | Stack | Responsibility |
|---|---|---|
| `diu-sec-web` | Vite + React + TypeScript + Tailwind CSS | Public website and admin UI |
| `diu-sec-api` | Express.js + TypeScript + Prisma + PostgreSQL | All data, authentication, permissions, files, PDFs and audit logs |

The current Next.js application remains untouched as the working reference until the new stack reaches feature parity.

---

## 2. Why separate them

- **Independent ownership:** frontend and backend can be reviewed, released and assigned to different teams.
- **Explicit API boundary:** all browser-to-server communication goes through documented REST endpoints instead of direct framework coupling.
- **Reusable backend:** the same API can later serve a mobile app, event check-in kiosk or external certificate verifier.
- **Simpler frontend hosting:** the React build is static and can be served by nginx/CDN.
- **No Next.js-specific coupling:** server actions, server rendering, cache tags and Next auth middleware are replaced by an ordinary HTTP API.

This is an organisational and delivery benefit, not a claim that the current site is technically broken.

---

## 3. Scope

### Public website — modules 01–14

Home/intro, committee, wings, membership application with digital ID card, events and seat registration, magazine, hall of fame, projects, certificate verification, notices, resources, partners/sponsors, gallery, FAQ and contact.

### Admin panel — modules A-01…A-12

Dashboard and analytics, membership management, committee and sessions, wings and rosters, events and attendance, certification engine, magazine CMS, project moderation, hall of fame curation, notice board, resources/media, RBAC and audit logs.

### Preserved behaviour

- Google SSO restricted to `@diu.edu.bd`.
- Role-based permissions: Super Admin, General Secretary, Wing Lead, Publication Editor.
- Wing Leads see and change only their own wing's data.
- Immutable audit log for every create/update/approve/revoke action.
- Transaction-safe event seat allocation; no overbooking.
- Unique certificate IDs with QR codes linking to public verification.
- Rate limiting and honeypots on public forms.
- Existing PostgreSQL schema, migrations, audit triggers and seed data.
- Existing visual identity: blue palette, brutalist styling, Bebas Neue / Source Sans 3 / Geist Mono, mobile ≥360px, keyboard access and reduced-motion support.

---

## 4. High-level architecture

```text
Browser
   │
   ▼
diu-sec-web (static React SPA, served by nginx/CDN)
   │  fetch /api with httpOnly session cookie
   ▼
diu-sec-api (Express)
   ├── Prisma → PostgreSQL
   ├── shared contract package (@diu-sec/contracts)
   ├── uploads volume served at /uploads
   └── pdf-lib + qrcode for cards/certificates
```

The frontend never accesses Prisma or the database directly. Every mutation is validated and authorised on the server.

---

## 5. Deliverables

1. Two Git repositories: `diu-sec-web` and `diu-sec-api`.
2. A shared `@diu-sec/contracts` package with the single source of validation rules and DTO types.
3. Complete REST API covering all public and admin modules.
4. Complete React frontend covering all public and admin modules.
5. Google OAuth sign-in with domain restriction and server-side RBAC.
6. PDF generation for membership ID cards and certificates, with QR verification.
7. Unit tests, API tests and Playwright end-to-end tests for: join flow, registration + check-in, certificate issue + verify, RBAC denial.
8. Seed script for demo data.
9. Deployment documentation for single-instance self-hosting.
10. Build-time prerendering for public routes so SEO/OpenGraph requirements remain in scope.

---

## 6. Migration and cutover

We will build in phases and check parity after each:

1. Bootstrap both repos, shared contracts package and build/test configuration.
2. API: authentication, RBAC, audit, membership and dashboard. Web: shell, routing, session and join/ID card.
3. Committee, wings, events/check-in and certificates/verification.
4. Magazine, projects, hall of fame and notices.
5. Resources, sponsors, gallery, FAQ/contact.
6. Admin parity for A-01…A-12, then hardening, e2e and deployment docs.

### Cutover assumptions

- The new API uses the **same PostgreSQL database and upload volume** as the live site during migration; writes to the old app are frozen at switchover.
- Existing certificate QR URLs keep resolving at the current origin and `/verify/<certId>` path. If the production origin changes, redirects will be added.
- Admins will be asked to sign in again after cutover; existing Next/Auth.js cookies are not migrated.
- The Google console must have the new `/api/auth/callback` redirect URI registered before cutover.

---

## 7. What we need from the client

| Item | Why it is needed |
|---|---|
| Confirmation of the fixed stack | This proposal replaces Next.js; we will not mix the two runtimes long-term. |
| Two empty repositories or permission to create them | Source code needs a home before development starts. |
| Google OAuth client ID/secret and permission to add the new callback URI | Admin sign-in depends on the exact registered redirect URI. |
| Final production domain/origin | Required for QR links, cookies, CORS and redirect rules. |
| Hosting for the static SPA, Express API, PostgreSQL and one upload volume | The documented deployment remains single-instance self-hosted. |
| Access to GitHub Packages or another private registry | Both repositories consume `@diu-sec/contracts`. |
| Approval of the prerendering dependency | Needed to keep public SEO/OpenGraph support in a React SPA. |

---

## 8. Out of scope

- Mobile apps, kiosk hardware integration or third-party API consumers beyond designing the API to allow them later.
- Microservices, Kubernetes or multi-instance high availability.
- Database redesign or new product features beyond parity with the current requirements.
- Migration of existing Auth.js cookies.

---

## 9. Acceptance criteria

- All modules listed in Section 3 work in the new stack.
- RBAC and audit behaviour matches the current application.
- `lint`, `typecheck`, unit tests and e2e tests pass in both repositories.
- Public pages work at 360px and desktop widths, are keyboard accessible and respect reduced motion.
- Demo seed data allows every major flow to be shown without manual setup.
- Deployment documentation allows a clean single-instance install.

---

## 10. Approval

Please confirm:

1. The two-repository React + Express target.
2. The cutover assumptions in Section 6.
3. The client responsibilities in Section 7.
4. The out-of-scope list in Section 8.

After approval, we will write the detailed implementation plan and begin with repository bootstrap and the shared contracts package.
