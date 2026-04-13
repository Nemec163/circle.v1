#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="${APP_DIR:-$ROOT_DIR}"
ENV_FILE="${ENV_FILE:-$APP_DIR/.env.vps.dev}"
COMPOSE_FILE="${COMPOSE_FILE:-$APP_DIR/docker-compose.vps-dev.yml}"

if [ ! -f "$ENV_FILE" ]; then
  echo "Missing env file: $ENV_FILE" >&2
  exit 1
fi

if [ ! -f "$COMPOSE_FILE" ]; then
  echo "Missing compose file: $COMPOSE_FILE" >&2
  exit 1
fi

detect_compose() {
  if docker compose version >/dev/null 2>&1; then
    echo "docker compose"
    return 0
  fi

  if command -v docker-compose >/dev/null 2>&1; then
    echo "docker-compose"
    return 0
  fi

  echo "Docker Compose is required on the server." >&2
  exit 1
}

read_env_value() {
  local key="$1"
  local default_value="$2"
  local value

  value="$(
    awk -F= -v key="$key" '$1 == key { sub(/^[^=]*=/, ""); print; exit }' \
      "$ENV_FILE" 2>/dev/null || true
  )"

  if [ -n "$value" ]; then
    printf '%s' "$value"
  else
    printf '%s' "$default_value"
  fi
}

wait_http_ok() {
  local label="$1"
  local url="$2"
  local attempts="${3:-60}"
  local delay_seconds="${4:-2}"
  local attempt=1

  while [ "$attempt" -le "$attempts" ]; do
    if curl --fail --silent --show-error "$url" >/dev/null 2>&1; then
      echo "Smoke passed: $label ($url)"
      return 0
    fi

    sleep "$delay_seconds"
    attempt=$((attempt + 1))
  done

  echo "Timed out waiting for $label ($url)" >&2
  exit 1
}

COMPOSE_COMMAND="$(detect_compose)"
API_PORT="$(read_env_value VPS_API_PORT 3001)"
ADMIN_PORT="$(read_env_value VPS_ADMIN_PORT 3000)"

compose() {
  ${COMPOSE_COMMAND} \
    --project-directory "$APP_DIR" \
    -f "$COMPOSE_FILE" \
    --env-file "$ENV_FILE" \
    "$@"
}

wait_service_healthy() {
  local service="$1"
  local attempts="${2:-60}"
  local delay_seconds="${3:-2}"
  local attempt=1

  while [ "$attempt" -le "$attempts" ]; do
    local container_id=""
    local status=""

    container_id="$(compose ps -q "$service" | tr -d '\n')"

    if [ -n "$container_id" ]; then
      status="$(
        docker inspect \
          --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' \
          "$container_id" 2>/dev/null || true
      )"

      if [ "$status" = "healthy" ]; then
        return 0
      fi
    fi

    sleep "$delay_seconds"
    attempt=$((attempt + 1))
  done

  echo "Timed out waiting for $service to become healthy" >&2
  exit 1
}

compose build api worker admin
compose up -d postgres redis
wait_service_healthy postgres
wait_service_healthy redis
compose run --rm --no-deps api pnpm --filter @circle/api migrate
compose up -d --force-recreate api worker admin

wait_http_ok "API health" "http://127.0.0.1:${API_PORT}/health"
wait_http_ok "Runtime config" "http://127.0.0.1:${API_PORT}/v1/config"
wait_http_ok "Admin sign-in" "http://127.0.0.1:${ADMIN_PORT}/sign-in"

compose ps
