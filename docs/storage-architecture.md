# Storage & Directus Isolation Architecture

Regina Cloud supports two persistence adapters behind a unified `StorageAdapter` interface (`apps/api/src/storage/interface.ts`):

## 1. Primary Production Mode: Isolated Directus + PostgreSQL (`STORAGE_DRIVER=directus`)

On the existing Hetzner CX23 server (`167.233.144.148`), Directus 12.3.0 (`scenerush-content-directus-1`) and PostgreSQL 17 (`scenerush-content-database-1`) already serve `cms.167.233.144.148.sslip.io` on `127.0.0.1:8055` without exposing PostgreSQL to the Internet.

To preserve **£0 additional running cost** while guaranteeing strict separation from the unrelated SceneRush CMS, isolation is enforced across four layers:

1. **Table & Collection Namespace**: All Regina tables are strictly prefixed with `regina_` (`regina_products`, `regina_plans`, `regina_leads`, `regina_configurations`, `regina_events`, `regina_feedback`, `regina_settings`, `regina_experiments`, `regina_legacy_votes`) and grouped under the `regina_cloud` Directus folder. No SceneRush table, role, policy, or dashboard is modified.
2. **Least-Privilege Directus RBAC**: Fastify authenticates exclusively with a dedicated service user (`regina-api-service@reginacloud.dev`) belonging to the `Regina Cloud API Service` role and `Regina Cloud API Policy` (`admin_access=false`, `app_access=false`). Permissions exist **only** for `regina_*` collections. Any request against SceneRush collections (`series`, `episodes`, `pages`, `film_submissions`) or `directus_users` returns `403 Forbidden`.
3. **Code-Level Guard**: `DirectusStorageAdapter.assertReginaCollection()` rejects any collection identifier that does not start with `regina_`.
4. **Network Boundary**: Regina API connects to Directus strictly via HTTPS (`DIRECTUS_URL`), never connecting directly to PostgreSQL port `5432` and never attaching to the SceneRush Docker network. Secrets remain strictly in server-side `.env` (mode `0600`).

Verification script: `infrastructure/directus/verify-isolation.mjs`.

## 2. Isolated SQLite Fallback Alternative (`STORAGE_DRIVER=sqlite`)

If Directus must be decoupled in the future (or for local development, CI, and offline environments), switching `STORAGE_DRIVER=sqlite` runs Regina Cloud completely standalone using Node.js 24's built-in `node:sqlite` (`WAL` mode, foreign keys enabled, zero native compilation dependencies):

- Automatically creates all nine `regina_*` tables in `SQLITE_DB_PATH` (default `/data/regina-cloud.db`).
- Seeds default products, proposed GBP plans, configurator pricing rules, and P2 experiment templates idempotently.
- Imports aggregated historical votes from `LEGACY_VOTES_DB_PATH` (`/opt/regina-preview/data/regina.db`) into `regina_legacy_votes` without fabricating individual customer records.
- Powers the full protected `/admin` insights dashboard via `GET /api/v1/admin/metrics`.
