# Deployfin Redesign — Delivery & QA Report (Pre-V2.1)

- **Branch**: `design/deployfin-redesign` (branched from `dbfd82a`)
- **Isolated Pre-Production Preview**: `https://preview.167-233-144-148.sslip.io/` (`X-Robots-Tag: noindex, nofollow`, container `deployfin-preview-web` on `127.0.0.1:18090`)
- **Untouched Production V2 Baseline**: `https://regina.167-233-144-148.sslip.io/` (`dbfd82a`, `127.0.0.1:18088` + `127.0.0.1:18089`)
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
| `pnpm --filter @regina/validation test` | **PASS** (9/9) |
| `pnpm --filter @regina/api test` (incl. `ID-04` no-HTTP-token recovery fix) | **PASS** (5/5 suites) |
| `pnpm --filter @regina/web test` (Vitest + Testing Library) | **PASS** (7/7) |
| Prerendered HTML without JS (10 route assertions: title, robots, canonical, JSON-LD, no Regina leakage) | **PASS** (10/10) |
| Responsive overflow matrix (`320, 375, 390, 768, 1024, 1440, 1920px` × 6 routes + 200% zoom) | **PASS** (0 overflows, 0 console/page errors) |
| `prefers-reduced-motion: reduce` + Hero Starter↔Developer interaction | **PASS** |
| Lighthouse Lab — Mobile (`docs/lighthouse-summary.json`) | **100 / 100 / 100 / 100** (`FCP 0.8s`, `LCP 0.8s`, `TBT 0ms`, `CLS 0`) |
| Lighthouse Lab — Desktop (`docs/lighthouse-summary.json`) | **100 / 100 / 100 / 100** (`FCP 0.3s`, `LCP 0.3s`, `TBT 0ms`, `CLS 0`) |
| Live Isolated Preview HTTPS (`https://preview.167-233-144-148.sslip.io/`) | **PASS** (`HTTP 200`, `X-Robots-Tag: noindex, nofollow`, true `HTTP 404`, live `/api/v2/catalog`) |
| Untouched Production (`regina.167-233-144-148.sslip.io`) & Directus CMS | **PASS** (`HTTP 200`, zero downtime) |

> **Lab vs Field Separation**: Lighthouse scores above are **lab measurements** against local prerendered production artifacts. Field Core Web Vitals targets (`LCP ≤ 2.5s`, `INP ≤ 200ms`, `CLS ≤ 0.1` at p75) must be verified separately once deployed on the approved custom domain with real user traffic.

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

---

## 5. Isolated Preview Rollback

To immediately tear down `deployfin-preview-web` and restore the pre-preview Caddyfile without affecting `regina.167-233-144-148.sslip.io`, `cms.167.233.144.148.sslip.io`, or databases:

```bash
ssh root@167.233.144.148 'bash /opt/deployfin-preview/rollback-preview.sh'
```
