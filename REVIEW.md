# Regina Cloud v1.0 — Independent Technical Review Brief (`REVIEW.md`)

**Prepared by**: Gemini Neon  
**Target reviewer**: ChatGPT Codex (architecture, security, and testing review)  
**Specification**: Regina Cloud · Plan de implementación v1.0 (18 Dec 2026)  
**Live deployment**: https://regina.167-233-144-148.sslip.io/  
**Independent CMS (preserved untouched)**: https://cms.167.233.144.148.sslip.io/  
**Additional running cost**: **£0.00**

---

## 1. Executive Summary & Architectural Decisions

Regina Cloud v1.0 has been implemented, tested, and deployed as a commercial validation platform in **British English** with **GBP (£)** pricing and zero payment/provisioning functionality.

### Key Architectural Decisions

1. **Monorepo layout (`pnpm` workspaces)**: Follows Section 13 exactly (`apps/web`, `apps/api`, `packages/{ui,types,validation}`, `infrastructure/{docker,caddy,directus}`, `scripts/{deploy.sh,backup.sh,rollback.sh}`, `tests/`, `docs/`, `compose.yaml`, `.env.example`, `README.md`, `REVIEW.md`).
2. **Dual Storage Adapter (`STORAGE_DRIVER=directus` primary + `sqlite` isolated fallback)**:
   - Audited the existing Hetzner CX23 Directus 12.3.0 + PostgreSQL 17 stack (`scenerush-content`).
   - Verified 4-layer tenant isolation (`regina_*` namespace prefix + `regina_cloud` folder, dedicated least-privilege `Regina Cloud API Service` role/policy scoped exclusively to `regina_*`, code-level `assertReginaCollection()` guard, and HTTPS-only API access without direct PostgreSQL port 5432 access or modifying any SceneRush container/network).
   - Passed **13/13 automated Directus isolation tests** (`infrastructure/directus/verify-isolation.mjs`) proving `200` on `regina_*` collections and `403` on SceneRush (`series`, `episodes`, `pages`, `film_submissions`), `directus_users`, and unauthenticated `regina_leads`/`regina_events`/`regina_feedback`/`regina_configurations`.
   - Implemented a full, zero-native-dependency `SqliteStorageAdapter` (`node:sqlite`, WAL mode) for local dev, CI, and instant fallback (`docs/storage-architecture.md`).
3. **Preservation of legacy preview & historical votes**:
   - Left `/opt/regina-preview/` (`regina-preview-web-1` on `127.0.0.1:18087`) and `regina-preview-tunnel-1` (`cloudflare/cloudflared:latest`, active) completely untouched and running as a zero-downtime rollback target.
   - Imported the 2 historical aggregated SQLite votes (`Developer / now: 1`, `Starter / now: 1`) from `/opt/regina-preview/data/regina.db` into `regina_legacy_votes` as **aggregated historical counts only**—never fabricated into individual leads.
4. **Authoritative server-side GBP configurator & honest revenue separation**:
   - Configurator pricing rules live in CMS `regina_settings.configurator_pricing` (editable in Directus without redeployment) and are recalculated authoritatively on `POST /api/v1/configurations` (client-supplied totals are ignored).
   - Verified exact match with the plan's example: 4 vCPU, 8 GB RAM, 100 GB SSD, London, Ubuntu, Backup=true → **£24.99/month**.
   - Hourly GPU rates (`£0.59/hour`+) are **never** rolled into monthly recurring totals unless the user supplies an explicit monthly hours estimate. `GET /api/v1/admin/metrics` explicitly reports `collected_revenue_gbp: 0` with a projection disclaimer.
5. **Frontend performance & privacy**:
   - Self-hosted Latin Inter font subsets (`@fontsource/inter/latin-*.css`)—zero Google Fonts third-party requests, strict CSP, zero tracking cookies.
   - Split `@regina/validation/client` from Zod so Zod is excluded from the browser bundle; route-level code splitting keeps non-home route chunks at 0.65–2.96 kB gzipped.

---

## 2. Completed Features (Mapped to Phases 0–10)

| Phase | Priority | Status | Delivered Artefacts |
| :--- | :--- | :--- | :--- |
| **0 · Audit, Backup & Restore** | P0 | **Complete** | Audited Hetzner CX23, Caddyfile, `/opt/regina-preview/`, SQLite votes, `regina-preview-tunnel-1`, and `scenerush-content`. Saved checksummed backups in `/var/backups/regina-cloud/phase0-20261218T182720Z` and tested SQLite restore (`PRAGMA integrity_check = ok`) + Postgres dump verification (48 tables). |
| **1 · Design System & Home** | P0 | **Complete** | `#080C14` / `#111827` / `#6366F1` (`#5146CE` AA button fill) / `#22D3EE` / `#10B981` / `#F8FAFC`, Inter font, Lucide icons, 12-col layout, 12px radii, `prefers-reduced-motion`, Figure 01 hero + rack visual + 3-plan preview strip, exact 10-section homepage order, British English. |
| **2 · Products & Pricing** | P0 | **Complete** | `/products` overview, 5 dedicated product pages (`/products/cloud-vps`, `/products/dedicated-servers`, `/products/gpu-cloud`, `/products/android-build-cloud`, `/products/private-cloud`), `/pricing` with all 5 VPS tiers (Starter £9.99 through Enterprise Contact us) + cross-service GBP table, `/infrastructure`, `/about`, `/privacy`. |
| **3 · Waitlist & Fastify API** | P0 | **Complete** | 4-step accessible wizard (`WaitlistWizard.tsx`) with state preservation on back navigation, skip optional Step 2, exact Step 3 & Step 4 questions, separate privacy acknowledgement vs optional marketing consent, honeypot anti-spam, email deduplication/upsert, confirmation only after persistence. Fastify `/api/v1/*` + legacy-compatible `GET /health` (`200 ok`) + OpenAPI 3.1 (`docs/openapi.json` & `/api/v1/openapi.json`). |
| **4 · Isolated Directus / Fallback** | P0 | **Complete** | Provisioned `regina_cloud` folder + 9 `regina_*` collections, relations, least-privilege role/policy/token, seeded catalogue & legacy votes, verified 13/13 isolation checks, documented & implemented SQLite fallback. |
| **5 · Analytics & Insights Panel** | P0 | **Complete** | Strict 9-event allowlist (`POST /api/v1/events`), PII key & value rejection, HMAC-SHA256 anonymous `visitor_hash`, protected `GET /api/v1/admin/metrics`, provisioned 12-panel **Directus Insights** dashboard (`Regina Cloud · Validation Insights`), plus protected in-memory Bearer `/admin` view. |
| **6 · Interactive Configurator** | P1 | **Complete** | Real-time GBP estimator (`ResourceConfigurator.tsx`) with CPU, RAM, SSD, transfer, GPU (+ optional explicit hours), region, OS, backups, CMS-editable pricing rules, server recalculation, and direct link into waitlist registration. |
| **7 · Android Build Cloud** | P1 | **Complete** | Dedicated `/products/android-build-cloud` landing covering remote Gradle compilation, shared cache, pre-installed Android SDKs, CI/CD, dedicated runners, parallel builds, automated tests, clearly labelled **illustrative future CLI** (`regina login`, `regina build assembleDebug`, `regina build bundleRelease` — non-executing), and interactive build-profile pre-fill. |
| **8 · SEO & Optimisation** | P1 | **Complete** | Per-route `<title>`, `<meta name="description">`, OpenGraph, `en-GB`, `robots.txt`, `sitemap.xml`, immutable hashed asset caching, gzip/zstd compression, self-hosted Latin fonts. |
| **9 · Tests, Deploy & Verify** | P0 | **Complete** | Unit, API integration (with restart persistence), React UI, Directus isolation, live HTTPS E2E (with restart persistence + cleanup), CMS regression, and Lighthouse measurements. |
| **10 · A/B Experiments** | P2 | **Complete (Ready, Disabled by Default)** | `regina_experiments` collection + deterministic SHA-256 assignment endpoint (`GET /api/v1/experiments/assign`) wired into `CatalogueContext` and `HomePage`; kept `default_experiment_enabled = false` and `hero_cta_copy` in `draft` until the 30-day baseline is measured. |

---

## 3. Reproducible Test & Verification Results

### Automated Local Suites (All Passing)

| Suite | Command | Result |
| :--- | :--- | :--- |
| TypeScript monorepo check | `pnpm typecheck` | **PASS** (5/5 workspace packages, 0 errors) |
| Production build | `pnpm build` | **PASS** (5/5 packages; Vite `dist/index.html` 0.89 kB gz, CSS 6.09 kB gz, lazy route chunks 0.65–2.96 kB gz) |
| Validation & pricing unit tests | `pnpm --filter @regina/validation test` | **PASS** (5/5 tests: £24.99 spec match, 4 VPS tiers, hourly GPU separation, allowlist/PII rejection, consent/honeypot) |
| API integration + restart test | `pnpm --filter @regina/api test` | **PASS** (1/1 comprehensive flow: `/health`, catalogue, server-side £24.99 recalculation ignoring tampered payload, waitlist deduplication, honeypot 400, PII event 400, admin 401/200, legacy votes, OpenAPI 3.1, close & reopen SQLite restart persistence) |
| React UI component tests | `pnpm --filter @regina/web test` | **PASS** (3/3 Vitest + Testing Library tests: £24.99 configurator default, 4-step wizard back/forward preservation & persistence-gated confirmation, Android Build Cloud illustrative CLI disclaimer) |
| OpenAPI export | `pnpm openapi:export` | **PASS** (`docs/openapi.json` generated) |

### Live Hetzner Production Verification (All Passing)

- **Directus Isolation (`verify-isolation.mjs` over HTTPS)**: **13/13 PASS** (4 `regina_*` reads `200`; 4 SceneRush collections + `directus_users` `403`; 4 unauthenticated private `regina_*` collections `403`).
- **Live HTTPS E2E (`tests/e2e/run-e2e.mjs` against `https://regina.167-233-144-148.sslip.io` with `ALLOW_WRITE_TESTS=true`)**: **15/15 PASS** (including live `POST /configurations` £24.99 server recalculation, `POST /waitlist` creation + deduplication, `POST /events` PII rejection & valid accept, protected `/admin/metrics`, and Directus CMS regression check).
- **Live Container Restart Persistence**: Restarted `regina-cloud-api-1` (`docker compose restart api`) and verified persisted E2E lead (`unique_leads: 1`) and preserved legacy votes (`total_votes: 2`) survived restart; subsequently purged the 4 synthetic E2E rows from PostgreSQL so production starts cleanly at `unique_leads: 0`, `total_votes: 2`.
- **TLS / HTTPS Verification**: `openssl s_client` and `curl -vI` confirmed **TLS 1.3** (`AEAD-CHACHA20-POLY1305-SHA256`), Let's Encrypt `YE2` chain (`Verify return code: 0 (ok)`), HTTP/2, HSTS, CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`.
- **Backup & Restore Verification**:
  - Phase 0 baseline: `/var/backups/regina-cloud/phase0-20261218T182720Z` (SQLite extracted to isolated temp dir → `PRAGMA integrity_check = ok`, 2 votes restored; Postgres dump verified gzip integrity & 48 `CREATE TABLE` statements).
  - Pre-deployment backup: `/var/backups/regina-cloud/backup-20261218T185022Z` with `SHA256SUMS`.

### Lighthouse Measurements (`docs/lighthouse-summary.json`)

Measured with real headless Google Chrome against the exact production Vite build (`apps/web/dist`) + live Fastify API (`http://127.0.0.1:4173/`):

| Preset | Performance | Accessibility | Best Practices | SEO | FCP | LCP | TBT | CLS |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Mobile** | **100** | **100** | **100** | **100** | 0.8 s | 0.8 s | 0 ms | 0.019 |
| **Desktop** | **100** | **100** | **100** | **100** | 0.2 s | 0.2 s | 0 ms | 0.002 |

---

## 4. Hetzner CX23 Resource & Security Exposure Report

Captured post-deployment on `docker-ce-ubuntu-4gb-nbg1-1` (2 vCPU, 3.7 GiB RAM, 38 GB disk):

- **Host Memory**: `1.0 GiB` used / `3.7 GiB` total (**2.7 GiB available**).
- **Host Disk**: `7.4 GB` used / `38 GB` total (**21%**, 29 GB free).
- **Container Footprint**:
  - `regina-cloud-web-1`: `3.06 MiB / 96 MiB` RAM, `0.00%` CPU (healthy, `read_only: true`, `cap_drop: [ALL]`, non-root `nginx-unprivileged`).
  - `regina-cloud-api-1`: `33 MiB / 256 MiB` RAM, `0.04%` CPU (healthy, `read_only: true`, `cap_drop: [ALL]`, non-root `node`).
  - `regina-preview-web-1`: `18.57 MiB / 256 MiB` RAM (preserved healthy for rollback).
  - `regina-preview-tunnel-1`: `14.44 MiB` RAM (active, untouched, not depended upon).
  - `scenerush-content-directus-1`: `262.9 MiB` RAM (Up 3 months, untouched).
  - `scenerush-content-database-1`: `51.82 MiB` RAM (Up 3 months, untouched).
- **Listening Ports (`ss -tlnp`)**:
  - Public (`0.0.0.0` / `[::]`): **ONLY** `22` (sshd), `80` (Caddy HTTP→HTTPS redirect), `443` (Caddy TLS).
  - Loopback-only (`127.0.0.1`): `18087` (legacy preview), `18088` (Regina web), `18089` (Regina API), `8055` (Directus), `2019` (Caddy admin).
  - PostgreSQL (`5432/tcp`): **Internal Docker network only**, not published on host or Internet.

---

## 5. Security Considerations

1. **Secrets Hygiene**: Zero credentials committed to git or bundled in `apps/web`. Server secrets (`DIRECTUS_STATIC_TOKEN`, `ADMIN_API_TOKEN`, `ANALYTICS_SALT`) were generated directly on Hetzner with `openssl rand -hex 32` inside `/opt/regina-cloud/.env` (`chmod 600`).
2. **Input & Abuse Controls**: Zod validation on every write route, per-IP global and route-specific `@fastify/rate-limit`, anti-spam honeypot field (`website_url`), body size capped at 64 KiB, timing-safe Bearer comparison (`crypto.timingSafeEqual`) on `/api/v1/admin/metrics`, email normalisation and deduplication.
3. **Privacy & UK GDPR**: Dedicated `/privacy` notice (`v2026-12-v1`), 365-day retention documented, consent timestamp/purpose/version recorded per lead, separate opt-in marketing checkbox defaulting to `false`, and server-enforced zero-PII guard on `/api/v1/events`.
4. **Honest Claims**: No fabricated testimonials, fake SLAs, fake datacentres, or live-build claims. Current Nuremberg hosting vs proposed London/UK/EU regions is disclosed clearly across the site.
5. **Observation for Codex Review**: `ufw` is currently `inactive` on the Hetzner host (relies on container loopback bindings + Hetzner firewall if configured). Enabling host `ufw` allowing only `22/tcp`, `80/tcp`, `443/tcp` is recommended as a follow-up hardening step (intentionally not toggled automatically to avoid locking out active SSH/Hetzner firewall rules without owner confirmation).

---

## 6. Pending Work, Known Limitations & Unverified Items

Please pay special attention to the items below that **could not be verified** or remain intentionally pending:

1. **Unverified — Direct Lighthouse over `https://regina.167-233-144-148.sslip.io/`**: Local macOS headless Chrome failed TLS handshake against `*.sslip.io` (`CHROME_INTERSTITIAL_ERROR` / `net_error -15`) due to workstation corporate endpoint TLS inspection. Lighthouse scores (`100/100/100/100` mobile & desktop) were measured against the exact production `apps/web/dist` bundle served locally alongside the Fastify API, while live HTTPS/TLS 1.3 validity on `regina.167-233-144-148.sslip.io` was verified independently via `openssl s_client` and `curl`. Recommend running an external PageSpeed Insights / Lighthouse run against `https://regina.167-233-144-148.sslip.io/` from an unmanaged network.
2. **Unverified — Live Cutback Execution of `scripts/rollback.sh`**: Script syntax (`bash -n`), backup Caddyfile validity (`caddy validate --config /etc/caddy/Caddyfile.pre-regina-v1.bak`), and target preview availability (`http://127.0.0.1:18087/health` → `200 ok`) were all verified, without intentionally taking v1.0 offline during this session.
3. **Unverified — Manual Screen-Reader & Real-Device Browser QA**: Automated accessibility tests and Lighthouse Accessibility (`100`) passed, but manual VoiceOver/NVDA and physical mobile viewport testing have not been performed.
4. **Pending — Privacy Contact Email & Custom Domain**: `/privacy` currently references a placeholder email (`privacy@reginacloud.example`) and the deployment uses `regina.167-233-144-148.sslip.io`. Replace both once a production domain and mailbox are chosen.
5. **Pending — Scheduled Backups & Legacy Tunnel Cleanup**: `scripts/backup.sh` is verified on demand; add a daily systemd timer or cron job on Hetzner for automated retention. `regina-preview-tunnel-1` remains active as instructed ("do not depend on it or delete it automatically"); Luis may remove it manually once confident in Caddy HTTPS.
6. **Pending — P2 A/B Experiment Activation**: `hero_cta_copy` is seeded in `draft` mode with `default_experiment_enabled = false`. Enable via Directus (`regina_settings` + `regina_experiments`) only after collecting a baseline sample.
7. **Known Limitation — Single-Node Metrics Pagination**: `DirectusStorageAdapter.getMetricsData()` fetches matching rows within `periodDays` (`limit=-1`) and aggregates in Node. This is fast for thousands of pilot rows; for >50k events, migrate metrics queries to Directus `/items/...?aggregate[count]=*` or SQL views.

---

## 7. Rollback Instructions

If any issue arises in production, restore the original `/opt/regina-preview/` deployment (`127.0.0.1:18087`) in under 5 seconds without touching Directus or PostgreSQL:

```bash
ssh root@167.233.144.148 'bash /opt/regina-cloud/scripts/rollback.sh'
```

To also stop the v1.0 containers after rolling back Caddy:

```bash
ssh root@167.233.144.148 'cd /opt/regina-cloud && docker compose down'
```

Full pre-deployment backups (Caddyfile, `/opt/regina-preview` tarball, legacy SQLite DB, and PostgreSQL dump with SHA256 checksums) are stored under `/var/backups/regina-cloud/` (`chmod 700/600`).
