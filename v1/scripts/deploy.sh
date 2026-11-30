#!/usr/bin/env bash
#
# Deploy private-clipboard v1 on the local server.
# Run by the GitHub Actions self-hosted runner on every push to master,
# but also usable by hand:  bash v1/scripts/deploy.sh
#
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/axelludwig/private-clipboard.git}"
APP_DIR="${APP_DIR:-$HOME/apps/private-clipboard}"
BRANCH="${DEPLOY_BRANCH:-master}"
PM2_NAME="${PM2_NAME:-private-clipboard-api}"

echo "==> Deploying '$BRANCH' into $APP_DIR"

# First run: clone the repo into the stable deploy directory.
if [ ! -d "$APP_DIR/.git" ]; then
  echo "==> Cloning $REPO_URL"
  git clone "$REPO_URL" "$APP_DIR"
fi

cd "$APP_DIR"
git fetch --all --prune
git reset --hard "origin/$BRANCH"

# --- API (server) ---------------------------------------------------------
echo "==> Installing server dependencies"
cd "$APP_DIR/v1/server"
npm ci --omit=dev 2>/dev/null || npm install --omit=dev

if [ ! -f .env ]; then
  echo "!! WARNING: v1/server/.env is missing — copy .env.example and set"
  echo "!!          APP_PASSWORD and JWT_SECRET before the app will work."
fi

# --- Client (build static files) ------------------------------------------
echo "==> Building client"
cd "$APP_DIR/v1/client"
npm ci 2>/dev/null || npm install
npm run build   # outputs v1/client/dist (served by nginx)

# --- (Re)start the API with pm2 -------------------------------------------
echo "==> Restarting API via pm2 ($PM2_NAME)"
cd "$APP_DIR/v1/server"
if pm2 describe "$PM2_NAME" >/dev/null 2>&1; then
  pm2 reload "$PM2_NAME" --update-env
else
  pm2 start npm --name "$PM2_NAME" -- start
fi
pm2 save

echo "==> Deploy complete."
