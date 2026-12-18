#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/regina-cloud}"
CADDYFILE="${CADDYFILE:-/etc/caddy/Caddyfile}"
REGINA_HOST="${REGINA_HOST:-https://regina.167-233-144-148.sslip.io}"
CMS_HOST="${CMS_HOST:-https://cms.167.233.144.148.sslip.io}"

cd "${APP_DIR}"

if [[ ! -f "${APP_DIR}/.env" ]]; then
  echo "[deploy] ERROR: ${APP_DIR}/.env not found. Create it from .env.example (chmod 600)." >&2
  exit 1
fi

echo "[deploy] Step 1/5: Taking pre-deployment backup..."
bash "${APP_DIR}/scripts/backup.sh"

echo "[deploy] Step 2/5: Building and starting Regina Cloud containers..."
docker compose -f compose.yaml up -d --build --remove-orphans

echo "[deploy] Step 3/5: Waiting for local health checks..."
for i in $(seq 1 30); do
  if [[ "$(curl -sS http://127.0.0.1:18089/health || true)" == "ok" ]] && curl -fsS http://127.0.0.1:18088/robots.txt >/dev/null 2>&1; then
    echo "[deploy] Containers healthy (api:18089 + web:18088)"
    break
  fi
  if [[ "$i" -eq 30 ]]; then
    echo "[deploy] ERROR: Containers did not become healthy in time." >&2
    docker compose logs --tail=50
    exit 1
  fi
  sleep 2
done

echo "[deploy] Step 4/5: Validating and reloading Caddy..."
cp -a "${CADDYFILE}" "${CADDYFILE}.pre-regina-v1.bak"
cp "${APP_DIR}/infrastructure/caddy/Caddyfile.production" "${CADDYFILE}"
caddy validate --config "${CADDYFILE}"
systemctl reload caddy

echo "[deploy] Step 5/5: Running live HTTPS & CMS regression checks..."
sleep 2
[[ "$(curl -fsS "${REGINA_HOST}/health")" == "ok" ]] || { echo "[deploy] ERROR: Regina /health failed" >&2; exit 1; }
curl -fsS "${REGINA_HOST}/api/v1/health" | grep -q '"status":"ok"' || { echo "[deploy] ERROR: Regina /api/v1/health failed" >&2; exit 1; }
CMS_STATUS="$(curl -s -o /dev/null -w '%{http_code}' "${CMS_HOST}/server/health")"
if [[ "${CMS_STATUS}" != "200" && "${CMS_STATUS}" != "403" ]]; then
  echo "[deploy] ERROR: Unexpected Directus CMS status ${CMS_STATUS}" >&2
  exit 1
fi

echo "[deploy] Deployment verified cleanly. Regina=${REGINA_HOST} (200 ok), CMS=${CMS_HOST} (${CMS_STATUS})."
