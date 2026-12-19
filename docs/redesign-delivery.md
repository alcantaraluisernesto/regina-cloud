# Deployfin Redesign & V2.1 Simplified Registration — Delivery & QA Report

- **Branch**: `design/deployfin-redesign` (branched from `dbfd82a`)
- **Isolated Pre-Production Preview**: `https://preview.167-233-144-148.sslip.io/` (`X-Robots-Tag: noindex, nofollow`, isolated stack: `deployfin-preview-web` on `127.0.0.1:18090`, `deployfin-preview-api` on `127.0.0.1:18091`, `deployfin-preview-postgres` internal network only, total RAM ~83 MiB)
- **Untouched Production V2 Baseline**: `https://regina.167-233-144-148.sslip.io/` (`dbfd82a`, `127.0.0.1:18088` + `127.0.0.1:18089`, `regina-cloud-v2-postgres-1`)
- **Untouched Directus CMS**: `https://cms.167.233.144.148.sslip.io/`
- **Runtime Mode**: Simulation only (zero real payments, zero live servers, zero external paid calls)

---

## 1. Summary of Changes

### Security & Brand Prerequisites
- **Password Recovery Leak Fixed (`ID-04`)**: `POST /api/v2/auth/recover` in `apps/api/src/v2/routes.ts` no longer returns `simulated_reset_token` in the HTTP response body (always returns `{ accepted: true }`); reset tokens are recorded strictly server-side in `captured_emails`. Verified in `apps/api/src/v2/v2.test.ts`.
- **Public Email Branding**: User-facing captured emails in `apps/api/src/v2/routes.ts` and `apps/api/src/v2/services/provisioning.ts` use `PUBLIC_BRAND_NAME` (default `Deployfin`) and explicitly prefix simulated provisioning notices with `[Simulation only]`.
- **Internal Identifiers Preserved**: All `@regina/*` packages, `regina_*` Directus collections, `/api/v1/*`, `/api/v2/*` routes, permissions, and V1/V2 data models remain intact.

### Identity & Assets
- Exported exact 32×32 two-path fin-D symbol & raster assets under `apps/web/public/`:
  - `brand/deployfin-symbol.svg`, `brand/deployfin-mint.svg`, `brand/deployfin-petrol.svg`
  - `favicon.svg`, `favicon-16x16.png` (16×16), `favicon-32x32.png` (32×32), `apple-touch-icon.png` (180×180), `icon-192.png` (192×192), `icon-512.png` (512×512), `site.webmanifest`
  - `og/home.png` (1200×630 social preview without private data)
- Created `packages/ui/src/Logo.tsx` (automatically renders symbol-only at `<= 16px`, Inter 700 `-0.05em` wordmark, ¼ height clear-space option, dark/light tone variants).

### Visual System, Accessibility & Motion
- **Semantic Tokens (`apps/web/src/styles/globals.css`)**: Deep petrol `#07191F`, surface `#112A32`, accent mint `#80F1CC`, ink `#F3F9F7`, muted `#BDD1D6`, warning amber `#FFCD88`, focus ring `#E49620` (3px, 4px offset). Local Inter weights `400 / 600 / 700` only, `tabular-nums`, 48px minimum control height (Fitts), 10px control / 18px panel radii.
- **UI Primitives (`packages/ui/src/index.tsx`)**: Unified `Button`, `Input`, `Select`, `Textarea`, `Card`, `Badge`, `Alert`, `Switch`, `Dialog` (Escape + focus restore), `PricingCard`, `SkeletonBlock`, and `EmptyState`.
- **Motion**: Pointer-only 2px/160ms hover lift, 90ms press scale, staggered 320ms/60ms proposal rows on permanent `aria-live="polite"` panel, 220ms panel/drawer entrance (`cubic-bezier(.2,.8,.2,1)`), fully disabled under `prefers-reduced-motion: reduce`.

### Public Experience
- Replaced `HeroRackVisual` with `HeroProposalPreview` (`apps/web/src/components/HeroProposalPreview.tsx`): interactive Starter (`£14.99 / month · Within budget`) ↔ Developer (`£24.99 / month · Over budget` with amber colour + icon + text) toggle and expandable `Review example` details.
- Unified V2 catalogue adapter (`apps/web/src/lib/catalog-adapter.ts`) shared across `/`, `/pricing`, and `/products/cloud-vps`:
  - Corrected VPS capacities from live V2 catalogue: Starter **40 GB SSD**, Developer **80 GB SSD**, Professional **160 GB SSD**, Business **320 GB SSD**.
  - Default 3-tier presentation (Hick–Hyman) with progressive disclosure for Business and clearly separated **V1 Proposed** pre-launch services.
  - Explicit API unavailability banner + **Retry catalogue** action when `/api/v2/catalog` fails.
- Moved the 4-step early-access waitlist form off `/` strictly to `/waitlist` (with clear CTA on `/`).
- Added offline connection banner (`navigator.onLine`), accessible mobile drawer (`< 900px`) with Escape & focus return, and true `NotFoundPage` (`404.html`).

### Private Consoles
- **`/auth`**: Separated primary **Create account** / **Sign in** tabs with **Forgot password?** and **Verify** as subordinate actions, inline field errors, explicit `"Simulation demo — use synthetic credentials only"` warning, and no HTTP reset-token expectation.
- **`/dashboard`**: Top overview strip (Simulated servers, Monthly simulated GBP, `"Plan a server"`), responsive shell (`320–899px` drawer, `900–1199px` compact bar, `>= 1200px` `224px` sidebar + flexible editor + `320px` sticky cost summary), dynamic catalogue add-on pricing, observed backend status checking after simulated payment, manual configurator fallback, and destructive deletion confirmation `Dialog` requiring hostname entry and consequence review.
- **`/admin/integrations`**: Providers grouped by use (`Infrastructure`, `Billing`, `AI Models`, `Notifications & Deploy`), showing environment, last check date, icon+colour+text status, and separated **Save (Write-Only)** → **Test (Read-Only, non-activating)** → **Activate / Safe Rotate** with explicit simulation check disclaimer.

### SEO & Build-Time Prerendering
- Centralized brand, `SITE_URL`, `en-GB` metadata, and verified-only `WebSite`/`Organization` JSON-LD in `apps/web/src/lib/brand.ts` and `apps/web/src/lib/seo.ts`.
- Added SSR build + static HTML prerendering (`apps/web/src/entry-server.tsx`, `apps/web/scripts/prerender.mjs`) generating all 17 routes (`dist/index.html`, `dist/*/index.html`, `dist/404.html`), canonical-only `sitemap.xml`, and `robots.txt` allowing crawlers to read `noindex`.
- Updated `infrastructure/docker/nginx.conf` & `nginx.preview.conf` to serve prerendered HTML without redirect chains, return true HTTP `404` on unknown paths, and attach `X-Robots-Tag: noindex, nofollow` on private/preprod routes.

---

## 2. Automated Verification & Lab Performance

| Check | Result |
| :--- | :--- |
| `pnpm build` (all 5 packages + 17 prerendered static HTML routes) | **PASS** |
| `pnpm typecheck` (all 5 packages) | **PASS** |
| `pnpm --filter @regina/validation test` | **PASS** (10/10, incl. V2.1 password & access-method rules) |
| `pnpm --filter @regina/api test` (incl. `ID-04` + V2.1 QA-01..14 & QA-17) | **PASS** (6/6 suites) |
| `pnpm --filter @regina/web test` (Vitest + Testing Library, incl. V2.1 UI) | **PASS** (8/8) |
| Prerendered HTML without JS (10 route assertions: title, robots, canonical, JSON-LD, no Regina leakage) | **PASS** (10/10) |
| Responsive overflow matrix (`320, 375, 390, 768, 1024, 1440, 1920px` × 6 routes + V2.1 Auth/Welcome/Wizard + 200% zoom) | **PASS** (0 overflows, 0 console/page errors) |
| `prefers-reduced-motion: reduce` + Hero Starter↔Developer interaction | **PASS** |
| V2.1 Browser E2E (`QA-05, 06, 09, 11, 15, 16, 18`) | **PASS** (Signup→Dashboard measured in **2.50 s**, target `< 30 s`) |
| Lighthouse Lab — Mobile (`docs/lighthouse-summary.json`) | **100 / 100 / 100 / 100** (`FCP 0.8s`, `LCP 0.8s`, `TBT 0ms`, `CLS 0`) |
| Lighthouse Lab — Desktop (`docs/lighthouse-summary.json`) | **100 / 100 / 100 / 100** (`FCP 0.2s`, `LCP 0.2s`, `TBT 0ms`, `CLS 0`) |
| Live Isolated Preview HTTPS (`https://preview.167-233-144-148.sslip.io/`) | **PASS** (8/8 live checks: `HTTP 200`, `noindex`, true `404`, V2.1 minimal signup → `Personal Workspace`, inline verification, password-access order + one-time generated password, simulated provisioning, independent server password reset) |
| Untouched Production (`regina.167-233-144-148.sslip.io`) & Directus CMS | **PASS** (`HTTP 200`, zero downtime) |

> **Lab vs Field Separation**: Lighthouse scores above are **lab measurements** against local prerendered production artifacts. Field Core Web Vitals targets (`LCP ≤ 2.5s`, `INP ≤ 200ms`, `CLS ≤ 0.1` at p75) must be verified separately once deployed on the approved custom domain with real user traffic.

---

## 2B. Deployfin V2.1 — Simplified Registration & Dual Server Access (18 Acceptance Cases)

Implemented across `infrastructure/postgres/migrations/002_v2_1_simplified_registration_and_access.sql`, `packages/types`, `packages/validation`, `apps/api/src/v2/`, and `apps/web/src/pages/{AuthPage,DashboardPage}.tsx`:

| Case | Requirement | Verification Evidence | Status |
| :--- | :--- | :--- | :--- |
| **QA-01** | Minimal registration (email + password + required terms + separate optional marketing; no name/org/SSH/plan/card) | `app.test.tsx`, `v2.test.ts`, live preview | **PASS** |
| **QA-02** | Signup creates `Personal Workspace`, single owner membership, zero orders/servers/Stripe/AI calls | `v2.test.ts` + live preview | **PASS** |
| **QA-03** | Public primary CTA `"Get started free"` → `/auth?mode=register`; `"Sign in"` preserved | `Layout.tsx`, `HomePage.tsx`, `HeroProposalPreview.tsx`, live HTML | **PASS** |
| **QA-04** | Password Show/Hide toggle, password-manager autocomplete, inline validation, separate V1 waitlist link | `app.test.tsx`, `v21-auth-{390,1440}.png` | **PASS** |
| **QA-05** | First access opens `/dashboard` welcome (`"What would you like to build?"`), hides empty 0/£0.00 metrics, preserves `?plan=` as editable suggestion without contracting | `app.test.tsx`, `v21-welcome-{390,1440}.png` | **PASS** |
| **QA-06** | Unverified email can explore/quote freely via non-blocking reminder + Resend link; blocked (`403`) from creating infrastructure until verified | `v2.test.ts`, `app.test.tsx`, Chrome E2E | **PASS** |
| **QA-07** | Optional name & workspace name editable later in Account & Profile (`PATCH /api/v2/auth/profile`) | `v2.test.ts`, `DashboardPage.tsx` | **PASS** |
| **QA-08** | 3-step server wizard opens only by user choice (AI or manual); live GBP total updates; passwords never sent to AI | `v2.test.ts`, `DashboardPage.tsx` | **PASS** |
| **QA-09** | Server created with `access_method: 'password'` (generated 20-char one-time password shown once with Copy + `Cache-Control: no-store`, or strong custom password) without SSH key | `v2.test.ts`, Chrome E2E, live preview | **PASS** |
| **QA-10** | Server created with `access_method: 'ssh_key'` (existing or inline `.pub`, rejects private keys) keeps `PasswordAuthentication no` | `v2.test.ts`, `validation/src/v2.test.ts` | **PASS** |
| **QA-11** | Strong server password validation (≥14 chars, upper/lower/digit/symbol, no spaces/weak words), Linux SHA-512 crypt `$6$` hashing, zero plaintext in DB/cloud-init/outbox/audit/emails | `validation/src/v2.test.ts`, `v2.test.ts`, `templates.ts` | **PASS** |
| **QA-12** | Hardened cloud-init for both methods (`PermitRootLogin no`, user `regina`, `MaxAuthTries 3`, `fail2ban`); OS image support validated before payment | `v2.test.ts`, `templates.ts`, `DashboardPage.tsx` | **PASS** |
| **QA-13** | Step 2 shows only selected method's fields; switching `password ↔ ssh_key` immediately wipes prior secret/selection | `app.test.tsx`, `v21-access-step-{390,1440}.png` | **PASS** |
| **QA-14** | Account password recovery and server password reset (`POST /api/v2/servers/:id/reset-password`) are completely independent (`409` on `ssh_key` servers) | `v2.test.ts`, live preview | **PASS** |
| **QA-15** | Responsive check at `320, 390, 768, 1440 px` with zero horizontal overflow across Auth, Welcome, and Wizard | Chrome E2E (`run-v21-e2e-qa.mjs`) | **PASS** |
| **QA-16** | Reload preserves authenticated session; Sign out revokes session and redirects to `/auth?mode=login` | Chrome E2E (`run-v21-e2e-qa.mjs`) | **PASS** |
| **QA-17** | Migration `002_v2_1_simplified_registration_and_access.sql` preserves legacy V2 accounts/orders/servers as `ssh_key` with DB `CHECK` constraints | `v2.test.ts` + live Postgres 17 bootstrap | **PASS** |
| **QA-18** | Target `< 30 s` from opening `/auth?mode=register` to landing on `/dashboard` | Chrome E2E measured **2.50 s** (2,496 ms) | **PASS** |

---

## 3. Section 08 Acceptance Checklist Status

- [x] Symbol verified at 16, 24, 32, and 180 px on dark/light variants (16px renders symbol-only).
- [x] Provisional brand (`Deployfin`), favicons, manifest, OG card, and zero prior brand strings in public titles, footer, rendered HTML, and captured emails (pending final trademark/domain approval before production cutover).
- [x] Verified `320, 375, 390, 768, 1024, 1440, 1920px` + 200% zoom with zero horizontal overflow.
- [x] Verified `prefers-reduced-motion: reduce` removes motion while preserving all content and state toggles.
- [x] Verified V2 catalogue specs (`40/80/160/320 GB`), taxes (`0%` sim), add-ons, and totals align across Hero, Pricing, Dashboard, and `/api/v2/catalog`.
- [x] Verified over-budget warning (`£24.99` > `£20`), catalogue API failure + Retry button, and backend-observed order status polling.
- [x] Verified synthetic test registration (`/auth`) and early-access waitlist (`/waitlist`) remain strictly separated.
- [x] Verified zero simulated flows claim live servers or real card charges.
- [x] Verified initial HTML without JS contains title, description, canonical, OG tags, JSON-LD (`/`), `noindex` on private/preprod routes, true `404`, `robots.txt`, and canonical-only `sitemap.xml`.
- [ ] **Pending Owner / Real-Device QA**: Manual Safari iOS, Android Chrome, desktop Firefox/WebKit checks, VoiceOver/NVDA walkthrough, 5-person 5-second comprehension test, custom domain DNS/301 cutover (resolving corporate Mac Defender `*.sslip.io` block), and live promotion after brand sign-off.

---

## 4. Before / After Visual Comparison

Stored in `docs/visual-qa/`:
- `before-home-390.png` → `after-home-390.png`
- `before-home-1440.png` → `after-home-1440.png`
- `before-pricing-390.png` → `after-pricing-390.png`
- `before-pricing-1440.png` → `after-pricing-1440.png`
- `before-auth-390.png` → `after-auth-390.png`
- `before-auth-1440.png` → `after-auth-1440.png`
- `after-dashboard-390.png` & `after-dashboard-1440.png`
- V2.1 flows: `v21-auth-390.png`, `v21-auth-1440.png`, `v21-welcome-390.png`, `v21-welcome-1440.png`, `v21-access-step-390.png`, `v21-access-step-1440.png`

---

## 5. Isolated Preview Rollback

To immediately tear down `deployfin-preview-web`, `deployfin-preview-api`, `deployfin-preview-postgres`, and `deployfin-preview-net` and restore the pre-preview Caddyfile without affecting `regina.167-233-144-148.sslip.io`, `cms.167.233.144.148.sslip.io`, or production databases:

```bash
ssh root@167.233.144.148 'bash /opt/deployfin-preview/rollback-preview.sh'
```
