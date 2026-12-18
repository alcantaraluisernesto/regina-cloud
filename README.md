# Regina Cloud (V1 + V2)

Early-access commercial validation platform (**V1**) and managed cloud server control plane (**V2**, initial mode: **Simulation**) for UK & European infrastructure in GBP (£).

- **Live Preview**: https://regina.167-233-144-148.sslip.io/
- **Customer Portal (V2)**: `/auth` and `/dashboard`
- **Platform Admin & Secret Vault (V2, 2FA enforced)**: `/admin/integrations`
- **V1 Commercial Validation Insights**: `/admin` and Directus (`https://cms.167.233.144.148.sslip.io/`)
- **OpenAPI 3.1 Specification**: [`docs/openapi.json`](docs/openapi.json) (`/api/v1/openapi.json`)
- **Phase 00 Public Access RCA**: [`docs/phase00-public-access-rca.md`](docs/phase00-public-access-rca.md)
- **Storage & Isolation Architecture**: [`docs/storage-architecture.md`](docs/storage-architecture.md)
- **Technical Review & V2 QA Matrix**: [`REVIEW.md`](REVIEW.md)

## Architecture Overview

- **Public V1 Stack (Preserved 100%)**: British English marketing pages, GBP configurator, 4-step deduplicated waitlist, zero-PII analytics, and Directus `regina_*` collections (`/api/v1/*`). Waitlist signups never create V2 accounts.
- **V2 Control Plane (`/api/v2/*`)**:
  - **Transactional Database**: Isolated PostgreSQL 17 (`regina-cloud-v2-postgres-1`, 31 tables, versioned SQL migration `infrastructure/postgres/migrations/001_v2_initial.sql`) strictly separated from Directus/SceneRush. Uses `@electric-sql/pglite` automatically for zero-Docker local development & CI tests.
  - **Background Worker & Queue**: Redis 7 (`regina-cloud-v2-redis-1`) + `regina-cloud-worker-1` polling PostgreSQL transactional `outbox` with heartbeat healthchecks and automatic recovery on Redis interruption.
  - **Initial Mode (`simulation`)**: Deterministic local Hetzner, Stripe, OpenAI/DeepSeek, and captured-email adapters with zero outbound calls to paid providers. Switching to `production` is strictly gated on verified live-mode credentials and 2FA-authenticated administrators.
  - **Envelope-Encrypted Secret Vault**: Write-only integration credentials encrypted per version with AES-256-GCM DEKs wrapped by external `KMS_MASTER_KEY`.

## Quick Start (Local Development)

```bash
pnpm install
cp .env.example .env
pnpm build
pnpm dev
```

- Web UI: `http://127.0.0.1:5173` (V1 public pages + V2 `/auth`, `/dashboard`, `/admin/integrations`)
- Fastify API (V1 + V2): `http://127.0.0.1:3001` (auto-initialises PGlite + SQLite in local dev!)

## Running Tests

```bash
pnpm typecheck
pnpm test                                      # V1 + V2 validation (9), API/Postgres QA suites (5), React UI (4)
BASE_URL=https://regina.167-233-144-148.sslip.io pnpm test:e2e
```

## Production Operations (Hetzner CX23)

- **Deploy**: `bash scripts/deploy.sh` (automated backup → Docker Compose build/up → healthchecks → Caddy validate/reload → Regina + Directus CMS regression checks)
- **Backup**: `bash scripts/backup.sh` (Caddyfile, `/opt/regina-preview`, Directus Postgres, V2 transactional Postgres + SHA256SUMS)
- **Rollback to V1 Preview**: `bash scripts/rollback.sh` (restores Caddy cutover to untouched `127.0.0.1:18087`)
