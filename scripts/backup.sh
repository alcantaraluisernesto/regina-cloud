#!/usr/bin/env bash
set -euo pipefail

BACKUP_ROOT="${BACKUP_ROOT:-/var/backups/regina-cloud}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET_DIR="${BACKUP_ROOT}/backup-${TIMESTAMP}"

mkdir -p "${BACKUP_ROOT}" "${TARGET_DIR}"
chmod 700 "${BACKUP_ROOT}" "${TARGET_DIR}"

echo "[backup] Creating Regina Cloud backup in ${TARGET_DIR}"

# 1. Caddy configuration
if [[ -f /etc/caddy/Caddyfile ]]; then
  cp -a /etc/caddy/Caddyfile "${TARGET_DIR}/Caddyfile"
fi

# 2. Legacy /opt/regina-preview archive + SQLite db
if [[ -d /opt/regina-preview ]]; then
  tar -czf "${TARGET_DIR}/regina-preview.tar.gz" -C /opt regina-preview
  if [[ -f /opt/regina-preview/data/regina.db ]]; then
    cp -a /opt/regina-preview/data/regina.db "${TARGET_DIR}/legacy-regina.db"
  fi
fi

# 3. Regina Cloud runtime SQLite volume (if used)
if docker volume inspect regina-cloud_regina_cloud_data >/dev/null 2>&1; then
  docker run --rm \
    -v regina-cloud_regina_cloud_data:/src:ro \
    -v "${TARGET_DIR}:/dest" \
    alpine:3.21 \
    tar -czf /dest/regina-cloud-sqlite-volume.tar.gz -C /src .
fi

# 4. Directus PostgreSQL logical backup (read-only pg_dump)
if docker ps --format '{{.Names}}' | grep -qx 'scenerush-content-database-1'; then
  docker exec scenerush-content-database-1 sh -c \
    'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-acl' \
    | gzip -9 > "${TARGET_DIR}/directus-postgres.sql.gz"
  gzip -t "${TARGET_DIR}/directus-postgres.sql.gz"
fi

# 5. Regina Cloud V2 Transactional PostgreSQL logical backup (isolated from Directus)
if docker ps --format '{{.Names}}' | grep -qx 'regina-cloud-v2-postgres-1'; then
  docker exec regina-cloud-v2-postgres-1 sh -c \
    'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-acl' \
    | gzip -9 > "${TARGET_DIR}/regina-v2-postgres.sql.gz"
  gzip -t "${TARGET_DIR}/regina-v2-postgres.sql.gz"
fi

chmod 600 "${TARGET_DIR}"/* || true
(cd "${TARGET_DIR}" && sha256sum * > SHA256SUMS)
chmod 600 "${TARGET_DIR}/SHA256SUMS"

echo "[backup] Completed and checksummed in ${TARGET_DIR}"
ls -lh "${TARGET_DIR}"
