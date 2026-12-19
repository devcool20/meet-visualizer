#!/usr/bin/env bash
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/devcool20/meet-visualizer.git}"
REF="${REF:-main}"
APP_DIR="/opt/orumi"
SRC_DIR="${APP_DIR}/stash-live"

if [[ ! -f "${APP_DIR}/engine.env" ]]; then
  echo "Missing ${APP_DIR}/engine.env — copy Render export there first." >&2
  exit 1
fi

if ! command -v docker >/dev/null; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y docker.io git curl ca-certificates
  systemctl enable docker
  systemctl start docker
fi

if [[ ! -x /usr/local/bin/docker-compose ]]; then
  curl -fsSL https://github.com/docker/compose/releases/download/v2.30.3/docker-compose-linux-x86_64 -o /usr/local/bin/docker-compose
  chmod +x /usr/local/bin/docker-compose
fi

rm -rf "${SRC_DIR}"
git clone --depth 1 --branch "${REF}" "${REPO_URL}" "${SRC_DIR}"

docker build -f "${SRC_DIR}/engine/Dockerfile" -t orumi-engine:latest "${SRC_DIR}"

cp "${SRC_DIR}/deploy/lightsail/docker-compose.yml" "${APP_DIR}/"
cp "${SRC_DIR}/deploy/lightsail/Caddyfile" "${APP_DIR}/"
printf 'ORUMI_ENGINE_IMAGE=orumi-engine:latest\n' > "${APP_DIR}/.env"

cd "${APP_DIR}"
/usr/local/bin/docker-compose --env-file .env up -d --force-recreate

sleep 5
curl -fsS "http://127.0.0.1/health" || curl -fsS "http://127.0.0.1:5000/health" || true
echo "Bootstrap done."