#!/usr/bin/env bash
set -euo pipefail

# Immediately removes the isolated Deployfin preview container and restores the prior Caddyfile.
# Leaves regina.167-233-144-148.sslip.io, cms.167.233.144.148.sslip.io, and all databases untouched.

BACKUP_CADDY="/var/backups/regina-cloud/Caddyfile.pre-deployfin-preview"

docker rm -f deployfin-preview-web deployfin-preview-api deployfin-preview-postgres >/dev/null 2>&1 || true
docker network rm deployfin-preview-net >/dev/null 2>&1 || true

if [[ -f "$BACKUP_CADDY" ]]; then
  cp "$BACKUP_CADDY" /etc/caddy/Caddyfile
  caddy validate --config /etc/caddy/Caddyfile
  systemctl reload caddy
  echo "[rollback-preview] Restored Caddyfile from $BACKUP_CADDY and reloaded Caddy."
else
  echo "[rollback-preview] Warning: $BACKUP_CADDY not found; verify /etc/caddy/Caddyfile manually." >&2
fi
