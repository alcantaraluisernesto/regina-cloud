# Regina Cloud

Early-access commercial validation platform for proposed UK & European cloud infrastructure services in GBP (£).

- **Live Preview**: https://regina.167-233-144-148.sslip.io/
- **OpenAPI Specification**: [`docs/openapi.json`](docs/openapi.json) (and live at `/api/v1/openapi.json`)
- **Storage & Isolation Architecture**: [`docs/storage-architecture.md`](docs/storage-architecture.md)
- **Technical Review & Verification Report**: [`REVIEW.md`](REVIEW.md)

## Repository Layout

```text
regina-cloud/
  apps/
    web/                  # React 19, TypeScript, Vite, Tailwind CSS, Lucide, @fontsource/inter
    api/                  # Node.js 24, Fastify 5, Zod, OpenAPI 3.1, Directus & SQLite adapters
  packages/
    ui/                   # Shared shadcn/ui-inspired accessible primitives
    types/                # Shared domain TypeScript interfaces
    validation/           # Zod schemas, PII-free analytics guards, GBP pricing calculator
  infrastructure/
    docker/               # Hardened multi-stage Dockerfiles & Nginx SPA config
    caddy/                # Production Caddyfile routing (/api, /health, SPA)
    directus/             # Idempotent regina_* schema, least-privilege RBAC, Insights & isolation check
  scripts/
    deploy.sh             # Backup -> build/start Compose -> validate/reload Caddy -> smoke & CMS check
    backup.sh             # Timestamped Caddy + SQLite + PostgreSQL backups with SHA256SUMS
    rollback.sh           # Instant Caddy cutback to untouched /opt/regina-preview (127.0.0.1:18087)
  tests/
    e2e/                  # Reproducible end-to-end verification suite
  docs/                   # OpenAPI spec and architecture notes
  compose.yaml            # Hardened Docker Compose stack with resource limits
  .env.example            # Template environment file (never commit .env)
  REVIEW.md               # Independent review brief for ChatGPT Codex
```

## Quick Start (Local Development)

Requires Node.js >= 22.13 (Node 24 LTS recommended) and `pnpm@10.15.1`.

```bash
pnpm install
cp .env.example .env
# Edit .env and set ADMIN_API_TOKEN & ANALYTICS_SALT (STORAGE_DRIVER=sqlite works out of the box)

pnpm build
pnpm dev
```

- Web UI: `http://127.0.0.1:5173`
- Fastify API: `http://127.0.0.1:3001` (OpenAPI JSON at `/api/v1/openapi.json`)

## Running Tests

```bash
pnpm typecheck
pnpm test                                      # Unit (@regina/validation, @regina/web) + Integration (@regina/api)
BASE_URL=http://127.0.0.1:18088 ALLOW_WRITE_TESTS=true pnpm test:e2e
```

## Production Deployment (Hetzner CX23)

1. Copy `.env.example` to `/opt/regina-cloud/.env` (`chmod 600`) with generated secrets (`ADMIN_API_TOKEN`, `ANALYTICS_SALT`, and `DIRECTUS_STATIC_TOKEN` for `STORAGE_DRIVER=directus`).
2. Provision isolated Directus `regina_*` collections, least-privilege policy, and Insights dashboard:
   ```bash
   DIRECTUS_URL=http://127.0.0.1:8055 DIRECTUS_ADMIN_EMAIL=... DIRECTUS_ADMIN_PASSWORD=... \
     REGINA_SERVICE_TOKEN=... LEGACY_VOTES_DB_PATH=/opt/regina-preview/data/regina.db \
     node infrastructure/directus/bootstrap-directus.mjs
   ```
3. Verify isolation between Regina Cloud and existing SceneRush collections:
   ```bash
   DIRECTUS_URL=http://127.0.0.1:8055 DIRECTUS_STATIC_TOKEN=... \
     node infrastructure/directus/verify-isolation.mjs
   ```
4. Deploy safely (runs automated backup, container healthchecks, Caddy reload, and CMS regression check):
   ```bash
   bash scripts/deploy.sh
   ```
5. Instant rollback (if ever required):
   ```bash
   bash scripts/rollback.sh
   ```

## Commercial Validation Principles

- All pages are written in **British English** with **GBP (£)** pricing.
- All plans, prices, and UK regions are explicitly marked as **proposed pre-launch offers** with **no payment or binding reservation**.
- Historical votes from `/opt/regina-preview/data/regina.db` are preserved as aggregated counts in `regina_legacy_votes` and never fabricated into individual leads.
- Analytics events strictly enforce a 9-event allowlist and reject personal data (no emails, names, phone numbers, or raw IP addresses).
