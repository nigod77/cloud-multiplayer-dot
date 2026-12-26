#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
SERVICE_NAME="${SERVICE_NAME:-qujiang-night-watch.service}"
BRANCH="${DEPLOY_BRANCH:-main}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/api/me}"

log() { printf '[deploy] %s\n' "$*"; }
fail() { printf '[deploy] ERROR: %s\n' "$*" >&2; exit 1; }

[[ "$(id -un)" != root ]] || fail 'Run as the application user (ubuntu), not root.'
[[ -d "$APP_DIR/.git" ]] || fail "Git repository not found at $APP_DIR."
[[ -f "$APP_DIR/.env" ]] || fail "Missing private environment file: $APP_DIR/.env"
command -v git >/dev/null || fail 'git is required.'
command -v curl >/dev/null || fail 'curl is required.'
command -v npm >/dev/null || fail 'npm is required on the server PATH.'
sudo -n true || fail 'Passwordless sudo for systemctl is required.'

cd "$APP_DIR"
[[ "$(git branch --show-current)" == "$BRANCH" ]] || fail "Checkout must be on branch $BRANCH."
git diff --quiet && git diff --cached --quiet || fail 'Server has local tracked changes; refusing to overwrite them.'
[[ -z "$(git ls-files --others --exclude-standard)" ]] || fail 'Server has untracked files; move or commit them before deployment.'

BEFORE="$(git rev-parse --short HEAD)"
log "Pulling origin/$BRANCH (currently $BEFORE)."
PULLED=false
for attempt in 1 2 3 4 5; do
  if git pull --ff-only origin "$BRANCH"; then
    PULLED=true
    break
  fi
  if [[ "$attempt" -lt 5 ]]; then
    log "GitHub pull failed (attempt $attempt/5); retrying in 3 seconds."
    sleep 3
  fi
done
[[ "$PULLED" == true ]] || fail "Could not pull origin/$BRANCH after 5 attempts."
AFTER="$(git rev-parse --short HEAD)"
log "Deploying commit $AFTER."

log 'Installing locked production dependencies.'
npm ci --omit=dev

log 'Running application tests.'
npm test

log 'Applying database migrations.'
set -a
# shellcheck disable=SC1091
. "$APP_DIR/.env"
set +a
npm run db:migrate
unset DATABASE_URL

log "Restarting $SERVICE_NAME."
sudo systemctl restart "$SERVICE_NAME"
sudo systemctl is-active --quiet "$SERVICE_NAME" || {
  sudo systemctl --no-pager --full status "$SERVICE_NAME" || true
  fail "$SERVICE_NAME did not become active."
}

for attempt in $(seq 1 15); do
  if curl --fail --silent --max-time 2 "$HEALTH_URL" >/dev/null; then
    log "Deployment successful: $AFTER is running and the HTTP health check passed."
    exit 0
  fi
  sleep 1
done

sudo journalctl -u "$SERVICE_NAME" -n 40 --no-pager || true
fail "HTTP health check failed at $HEALTH_URL."
