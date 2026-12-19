# Regina Cloud V1 & V2 — Independent Technical Review Brief (`REVIEW.md`)

> **Deployfin Redesign & V2.1 Branch Update (`design/deployfin-redesign`)**: Full Deployfin brand, dark petrol/mint design system, V2 catalogue disk alignment (`40/80/160/320 GB`), `ID-04` password-recovery HTTP token removal, static HTML prerendering (17 routes, Lab Lighthouse 100/100/100/100), **V2.1 Simplified Registration & Dual Server Access** (2-field signup → `Personal Workspace` in 2.5 s, welcome empty-state, 3-step server wizard supporting SHA-512 crypt `$6$` server password or SSH public key, independent server password reset, migration `002`), and fully isolated pre-production preview (`https://preview.167-233-144-148.sslip.io/`, `noindex`, dedicated `deployfin-preview-web` + `deployfin-preview-api` + `deployfin-preview-postgres`) are documented in [`docs/redesign-delivery.md`](docs/redesign-delivery.md). Production `regina.167-233-144-148.sslip.io` remains untouched on `dbfd82a`.

**Prepared by**: Gemini Neon  
**Target reviewer**: ChatGPT Codex (architecture, security, and testing review)  
**Release**: Regina Cloud **V2.0.0-sim** + **Deployfin Redesign Preview** (`design/deployfin-redesign`)  
**Live V2 production (untouched)**: https://regina.167-233-144-148.sslip.io/  
**Isolated redesign preview (`noindex`)**: https://preview.167-233-144-148.sslip.io/  
**Independent CMS (preserved untouched)**: https://cms.167.233.144.148.sslip.io/  
**Additional running cost**: **£0.00** (Simulation mode; zero outbound calls to paid services)

---

## 1. Executive Summary & Release Status

**Pilot Launch Gate Status**: **SIMULATION DEPLOYED · PRODUCTION PILOT PENDING EXPLICIT OWNER GATES** (per Section 07).  
All core **V2 P0 engineering phases (Phases 00–07)** are implemented, tested against real PostgreSQL (`PGlite` in CI + isolated `postgres:17-alpine` + `redis:7-alpine` on Hetzner), and deployed in **Simulation mode** alongside the intact V1 site and untouched Directus/SceneRush CMS.

Production billing and billable cloud provisioning remain **explicitly locked off** until the remaining external gates are signed off by the owner (owned custom domain for `WEB-02`, live Stripe/Hetzner test-project credentials, cross-browser Playwright run, and explicit budget-capped authorisation for `OPS-09`).

---

## 2. Architecture & Security Summary (V2)

1. **Strict V1 / V2 Separation (`WEB-04`, `WEB-05`)**:
   - All V1 routes (`/`, `/products/*`, `/pricing`, `/infrastructure`, `/about`, `/waitlist`, `/privacy`, `/admin`, `/api/v1/*`, `/health`) and Directus `regina_*` collections remain intact.
   - Public header separates **Join Waitlist** (`/waitlist`) and **Create Server** (`/dashboard`). V1 waitlist submissions never create V2 users or subscriptions.
2. **Isolated Transactional Stack (`v2-postgres`, `v2-redis`, `worker`)**:
   - Dedicated `regina-cloud-v2-postgres-1` (`postgres:17-alpine`, 31 tables in `infrastructure/postgres/migrations/001_v2_initial.sql`) strictly separated from `scenerush-content-database-1` and bound exclusively to the internal Docker bridge (`5432/tcp` not published).
   - Dedicated `regina-cloud-v2-redis-1` (`redis:7-alpine`, AOF enabled, internal network only) + `regina-cloud-worker-1` (outbox poller + periodic reconciliation + `/tmp/worker-heartbeat` liveness healthcheck).
3. **Envelope-Encrypted Write-Only Secret Vault (`ADM-02`..`ADM-05`)**:
   - Every credential version is encrypted with a fresh 256-bit DEK (AES-256-GCM) wrapped by external `KMS_MASTER_KEY` (`apps/api/src/v2/security/vault.ts`).
   - `GET /api/v2/admin/integrations` returns only non-secret metadata (alias, status, version, last test summary). KMS unavailability halts secret operations with critical alert and zero plaintext fallback.
4. **Identity, 2FA & Tenant Isolation (`ID-01`..`ID-08`)**:
   - `scrypt` per-user salted passwords, brute-force lockout without account-existence disclosure, single-use expiring verify/reset tokens, immediate all-session revocation on password reset, RFC 6238 TOTP 2FA required on `/api/v2/admin/*`, live DB membership re-check on every request, and `platform_support_readonly` write blocking.
5. **Minor-Unit GBP Pricing, Signed Webhooks & Transactional Outbox (`PRE-01..06`, `PAY-01..14`, `VPS-01..13`)**:
   - All monetary calculations use integer pence (`gbp_minor`) with half-up rounding, versioned FX/VAT, minimum margin guardrails, and separate hourly GPU estimates.
   - `/api/v2/webhooks/stripe` verifies raw-body HMAC-SHA256 `Stripe-Signature` scoped by environment, deduplicates by `(provider, environment, provider_event_id)` and `invoice_id`, validates amount/currency/customer, checks canonical subscription state on out-of-order events, and writes payment + `outbox` task inside one PostgreSQL transaction.
   - Provisioning looks up by unique `regina_order_ref` before creation, enforces atomic org quota reservation (`SELECT ... FOR UPDATE`), pauses without silently moving regions on post-payment stockout, applies hardened cloud-init (`PasswordAuthentication no`, `UFW 22/80/443`, `PostgreSQL listen_addresses = 'localhost'`), blocks delivery if service verification fails, enforces dispute holds on deletion, and runs idempotent single-execution refunds on permanent failure.

---

## 3. Phase 00 Root Cause Analysis (`WEB-01` · `WEB-02` · `WEB-03`)

Full RCA: [`docs/phase00-public-access-rca.md`](docs/phase00-public-access-rca.md).

- **DNS & TLS verified**: `A` records resolve solely to `167.233.144.148` with no invalid `AAAA` record; `http://` returns `308` to `https://`; `openssl s_client` confirms TLS 1.3 Let's Encrypt chain (`Verify return code: 0 (ok)`).
- **Root cause of Chrome `ERR_SOCKET_NOT_CONNECTED`**: Chrome 159 NetLog captured `SOCKET_READ_ERROR { net_error: -15, os_error: 57 (ENOTCONN) }` immediately after ClientHello on `*.sslip.io` (even with PQ TLS disabled), while `https://example.com` succeeded cleanly. `systemextensionsctl list` confirmed **Microsoft Defender Network Extension (`com.microsoft.wdav.netext`)** is active on the affected corporate Mac and drops browser TLS sockets targeting wildcard dynamic-DNS `*.sslip.io` hostnames.
- **Permanent fix**: Point an owned custom domain (e.g., `reginacloud.co.uk`) to `167.233.144.148` and re-verify `WEB-01..03` from two networks and browsers before opening public onboarding.

---

## 4. V2 QA Matrix Status by ID (78 Cases)

### Automated Verification Commands

| Suite | Command | Result |
| :--- | :--- | :--- |
| TypeScript check | `pnpm typecheck` | **PASS** (5/5 packages) |
| Production build | `pnpm build` | **PASS** (5/5 packages) |
| Validation & pricing units | `pnpm --filter @regina/validation test` | **PASS** (9/9 tests: V1 + `PRE-02`, `PRE-04`, `PRE-05`, `PRE-06`, `VPS-08`) |
| V1 + V2 API & Postgres QA | `pnpm --filter @regina/api test` | **PASS** (5/5 suites against SQLite + real transactional PostgreSQL `PGlite`) |
| React UI component tests | `pnpm --filter @regina/web test` | **PASS** (4/4 Vitest + Testing Library tests) |
| Live Hetzner HTTPS E2E | `tests/e2e/run-e2e.mjs` (`ALLOW_WRITE_TESTS=true`) | **PASS** (19/19 checks incl. full V2 `OPS-01` flow + CMS regression) |
| Isolated V2 Postgres restore | `OPS-03` drill on Hetzner (`regina-v2-postgres.sql.gz`) | **PASS** (31 tables + rows restored in **4s**, RPO/RTO well within 15m/2h targets) |
| Lighthouse (V1/V2 web build) | `docs/lighthouse-summary.json` | **PASS** (Mobile & Desktop: **100 / 100 / 100 / 100**) |

### Case-by-Case Breakdown

| Area | Verified PASS (Automated / Live Evidence) | Partial / Pending External Gate / Post-Pilot |
| :--- | :--- | :--- |
| **WEB** (`WEB-01..06`) | `WEB-01` (DNS A/AAAA check), `WEB-03` (HTTP→HTTPS 308 + TLS 1.3 chain `Verify 0`), `WEB-04` (SPA + `/dashboard` auth gate + Directus CMS regression), `WEB-05` (V1 waitlist creates zero V2 accounts). | **`WEB-02` (BLOCKED ON `*.sslip.io`)**: Root cause confirmed (`com.microsoft.wdav.netext` drops `*.sslip.io` in Chrome); requires owned custom domain + 2-network browser re-test. **`WEB-06` (P1, PARTIAL)**: Lighthouse Accessibility 100; real mobile & screen-reader QA pending. |
| **ID** (`ID-01..08`) | **ALL 8/8 P0 PASS** (`apps/api/src/v2/v2.test.ts`): `ID-01`, `ID-02`, `ID-03`, `ID-04`, `ID-05`, `ID-06`, `ID-07`, `ID-08`. | None. |
| **ADM** (`ADM-01..08`) | **ALL 8/8 P0 PASS** (`apps/api/src/v2/v2.test.ts`): `ADM-01`, `ADM-02`, `ADM-03`, `ADM-04`, `ADM-05`, `ADM-06`, `ADM-07`, `ADM-08`. | None (live external credentials not configured yet; stays in `simulation` mode). |
| **IA** (`IA-01..09`) | **ALL 9/9 P0 PASS** (`apps/api/src/v2/v2.test.ts`): `IA-01` (£14.99 Spring Boot/PostgreSQL/Docker + missing `java_version` & `ssh_public_key`), `IA-02`, `IA-03`, `IA-04`, `IA-05`, `IA-06`, `IA-07`, `IA-08`, `IA-09`. | Live OpenAI/DeepSeek API contract calls pending admin key configuration in Staging. |
| **PRE** (`PRE-01..06`) | **ALL 6/6 P0 PASS** (`packages/validation/src/v2.test.ts` + `v2.test.ts`): `PRE-01`, `PRE-02` (2499p = £24.99), `PRE-03`, `PRE-04`, `PRE-05`, `PRE-06` (£0.59/hr + £5.90 separate 10h estimate). | None. |
| **PAY** (`PAY-01..14`) | **ALL 14/14 PASS** (`v2.test.ts` + live `OPS-01`): `PAY-01`..`PAY-13` (P0) + `PAY-14` (P1 proration preview). | Live Stripe Test-Mode dashboard webhook delivery pending Staging Stripe test keys. |
| **VPS** (`VPS-01..13`) | **ALL 13/13 P0 PASS** (`v2.test.ts` + `packages/validation/src/v2.test.ts`): `VPS-01`..`VPS-13` (including cloud-init hardening `VPS-09`). | `VPS-09` verified via rendered hardened cloud-init assertions; live disposable Linux VM execution awaits `OPS-09`. |
| **OPS** (`OPS-01..14`) | **PASS**: `OPS-01` (live HTTPS Hetzner E2E), `OPS-02` (manual configurator quote/order parity), `OPS-03` (4s isolated V2 Postgres restore drill), `OPS-06` (live Redis restart + worker recovery), `OPS-08` (secret redaction + captured email scoping), `OPS-10` (P1 backup/restore checksum). | **PENDING EXTERNAL / POST-PILOT**: `OPS-04` (live staging upgrade+rollback with in-flight orders), `OPS-05` (15-min 50-session load test), `OPS-07` (external alert channel webhook/PagerDuty/Slack delivery), **`OPS-09` (BLOCKED — requires explicit written owner budget authorisation & isolated billable Hetzner project)**, `OPS-11`–`OPS-14` (P1/P2 post-pilot phases 08–12, intentionally disabled in UI). |

---

## 5. Hetzner CX23 Capacity & Network Exposure Report (V2 Stack Running)

Captured after full V2 deployment on `docker-ce-ubuntu-4gb-nbg1-1` (2 vCPU, 3.7 GiB RAM, 38 GB disk):

- **Host Memory**: `1.1 GiB` used / `3.7 GiB` total (**2.6 GiB available**).
- **Host Disk**: `7.9 GB` used / `38 GB` total (**23%**, 28 GB free).
- **Container Footprint**:
  - `regina-cloud-web-1`: `3.04 MiB / 96 MiB` (healthy)
  - `regina-cloud-api-1`: `38.80 MiB / 256 MiB` (healthy)
  - `regina-cloud-worker-1`: `19.38 MiB / 192 MiB` (healthy via `/tmp/worker-heartbeat`)
  - `regina-cloud-v2-postgres-1`: `49.87 MiB / 256 MiB` (healthy, internal only)
  - `regina-cloud-v2-redis-1`: `3.35 MiB / 128 MiB` (healthy, internal only)
  - `regina-preview-web-1` (`19.19 MiB`) & `regina-preview-tunnel-1` (`14.45 MiB`): preserved untouched.
  - `scenerush-content-directus-1` (`263.3 MiB`) & `scenerush-content-database-1` (`43.55 MiB`): preserved untouched (Up 3 months).
- **Listening Ports (`ss -tlnp`)**:
  - Public: **ONLY `22`, `80`, `443`**.
  - Loopback-only (`127.0.0.1`): `18087`, `18088`, `18089`, `8055`, `2019`.
  - Databases & Redis (`5432`, `6379`): **Internal Docker networks ONLY**, zero host or public exposure.

---

## 6. Pending Work Before Opening Production Pilot

1. Attach an owned domain (replacing `*.sslip.io`) and re-run `WEB-01`, `WEB-02`, `WEB-03` across two networks and real Chrome/Safari/Android browsers.
2. Run Playwright multi-browser E2E (Chromium, Firefox, WebKit) and 15-minute 50-session concurrency soak (`OPS-05`).
3. Configure Staging Stripe test keys, OpenAI/DeepSeek keys, SMTP/Resend sender domain, and external alert routing (`OPS-07`).
4. Obtain explicit owner authorisation, cost cap, and isolated Hetzner client project before executing the single billable `OPS-09` trial.
5. Complete UK legal/tax/provider-ToS review, replace `privacy@reginacloud.example`, enable host `ufw` (22/80/443), and schedule daily cron for `scripts/backup.sh`.

---

## 7. Rollback Procedure

To immediately restore Caddy to the untouched V1 preview (`127.0.0.1:18087`) without losing V1 or V2 database state:

```bash
ssh root@167.233.144.148 'bash /opt/regina-cloud/scripts/rollback.sh'
```

Timestamped backups (including `regina-v2-postgres.sql.gz`, `directus-postgres.sql.gz`, `regina-preview.tar.gz`, `Caddyfile`, and `SHA256SUMS`) reside under `/var/backups/regina-cloud/` (`chmod 700/600`).
