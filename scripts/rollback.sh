#!/usr/bin/env bash
set -euo pipefail

CADDYFILE="${CADDYFILE:-/etc/caddy/Caddyfile}"
BACKUP_CADDYFILE="${1:-${CADDYFILE}.pre-regina-v1.bak}"
REGINA_HOST="${REGINA_HOST:-https://regina.167-233-144-148.sslip.io}"
CMS_HOST="${CMS_HOST:-https://cms.167.233.144.148.sslip.io}"

echo "[rollback] Restoring Caddy configuration to pre-deployment /opt/regina-preview (127.0.0.1:18087)..."

if [[ -f "${BACKUP_CADDYFILE}" ]]; then
  cp -a "${BACKUP_CADDYFILE}" "${CADDYFILE}"
else
  cat > "${CADDYFILE}" <<'EOF'
{
	servers :443 {
		protocols h1 h2
	}
}

cms.167.233.144.148.sslip.io {
	encode zstd gzip

	reverse_proxy 127.0.0.1:8055
}

# Regina preview managed (rollback target)
regina.167-233-144-148.sslip.io {
    encode zstd gzip
    reverse_proxy 127.0.0.1:18087
}
EOF
fi

caddy validate --config "${CADDYFILE}"
systemctl reload caddy

sleep 2
echo "[rollback] Verifying legacy preview health & CMS health..."
[[ "$(curl -fsS "${REGINA_HOST}/health")" == "ok" ]] || { echo "[rollback] ERROR: Rollback health failed" >&2; exit 1; }
CMS_STATUS="$(curl -s -o /dev/null -w '%{http_code}' "${CMS_HOST}/server/health")"
echo "[rollback] Complete. Regina restored to 127.0.0.1:18087 (200 ok); CMS status=${CMS_STATUS}."
echo "[rollback] Note: /opt/regina-cloud containers were left intact for inspection; stop them with: cd /opt/regina-cloud && docker compose down"
