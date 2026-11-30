# Deploying v1 — CI/CD with a self-hosted runner + pm2

This sets up: **push to `master` → GitHub Actions self-hosted runner on your WSL
box → build + pm2 restart**, with CI (build check) running on GitHub's runners
for every push and pull request.

```
GitHub (push master) ──▶ self-hosted runner (your WSL) ──▶ v1/scripts/deploy.sh
                                                             ├─ git reset --hard
                                                             ├─ npm install (server + client)
                                                             ├─ npm run build (client → dist)
                                                             └─ pm2 reload API
                                 nginx serves dist/ + proxies /api, /socket.io
```

## ⚠️ Security (read this)

A self-hosted runner executes workflow jobs **on your machine**. On a **public**
repo this is dangerous. The workflows here are arranged safely:

- `deploy.yml` (self-hosted) triggers **only on `push` to `master`** — code only
  you can push. It never runs on pull requests.
- `ci.yml` runs on `ubuntu-latest` (GitHub-hosted), so untrusted PR code never
  touches your server.

**Do not** add `pull_request` or `pull_request_target` triggers to the deploy
workflow. Strongly consider making the repository **private**.

## One-time server setup (on WSL Ubuntu)

### 1. Prerequisites
```bash
# Node 20 (nvm shown; or use NodeSource)
curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source ~/.bashrc && nvm install 20

sudo apt-get update && sudo apt-get install -y build-essential python3 nginx
npm install -g pm2
```

### 2. First deploy (creates the app dir and the pm2 process)
```bash
export APP_DIR=$HOME/apps/private-clipboard
bash <(curl -fsSL https://raw.githubusercontent.com/axelludwig/private-clipboard/master/v1/scripts/deploy.sh) || true
# then set secrets and run it again:
cp $APP_DIR/v1/server/.env.example $APP_DIR/v1/server/.env
nano $APP_DIR/v1/server/.env         # set APP_PASSWORD + JWT_SECRET
APP_DIR=$APP_DIR bash $APP_DIR/v1/scripts/deploy.sh
```

### 3. Make pm2 start on boot
```bash
pm2 startup        # run the command it prints (with sudo)
pm2 save
```

### 4. nginx
```bash
sudo cp $APP_DIR/v1/deploy/nginx.conf.example /etc/nginx/sites-available/private-clipboard
sudo nano /etc/nginx/sites-available/private-clipboard   # set root path + server_name
sudo ln -s /etc/nginx/sites-available/private-clipboard /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```
> nginx (user `www-data`) must be able to read `dist/` under your home dir:
> `chmod o+x $HOME $HOME/apps $HOME/apps/private-clipboard` if you hit 403s.

### 5. Install the GitHub Actions runner
Repo → **Settings → Actions → Runners → New self-hosted runner** (Linux x64) and
follow the shown commands, then install it as a service so it survives reboots:
```bash
cd ~/actions-runner
sudo ./svc.sh install
sudo ./svc.sh start
```
> The runner service needs `node`, `npm` and `pm2` on its PATH. With nvm, the
> simplest fix is to install Node via NodeSource (system-wide) instead of nvm,
> or add an `.env` PATH entry in the runner. Verify with a test push.

## That's it

From now on: **`git push` to `master`** → the runner builds and `deploy.sh`
restarts the API via pm2. Check progress in the repo's **Actions** tab, and on
the server with `pm2 logs private-clipboard-api` and `pm2 status`.

### Manual deploy / rollback
```bash
APP_DIR=$HOME/apps/private-clipboard bash $HOME/apps/private-clipboard/v1/scripts/deploy.sh
# rollback: checkout an older commit in the app dir, then re-run the script
```
