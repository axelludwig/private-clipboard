# Déploiement — private-clipboard v1

## CI

`.github/workflows/ci.yml`, sur les runners GitHub (jamais sur le serveur), à
chaque push et à chaque pull request : `npm ci` + `node --check` du serveur,
`npm ci` + `vite build` du client.

## CD : tirée par le serveur

Pas de runner auto-hébergé : le dépôt est public, et un runner sur le serveur
pourrait exécuter le code d'une pull request venue d'un fork. C'est le serveur
qui suit la branche `master` :

- timer systemd `private-clipboard-cd.timer`, toutes les 2 minutes ;
- script `~/cd/deploy-private-clipboard.sh` (utilisateur de l'appli), hors du dépôt.

Quand `origin/master` avance :

1. la nouvelle version est construite à part (`~/cd/private-clipboard/build`) :
   `npm ci`, `node --check`, `vite build`. En cas d'échec, la prod n'est pas touchée ;
2. le checkout de prod avance en fast-forward, `dist/` est remplacé, les
   `node_modules` du serveur aussi si `package-lock.json` a changé ;
3. `pm2 reload private-clipboard`, puis contrôle de `GET /api/health` ;
4. si l'API ne répond pas, la version précédente est remise automatiquement.

Le déploiement s'arrête (et prévient) si le checkout de prod a des
modifications non commitées, ou si `master` a été réécrite (force-push).
Un commit en échec n'est pas retenté ; `--force` le relance à la main.
Notifications ntfy (topic `deploys`), journal `~/cd/private-clipboard/deploy.log`.

**On ne commite pas dans le checkout de prod** : on pousse sur `master`, le
serveur suit.

## Installation sur un nouveau serveur

1. Cloner le dépôt, créer `v1/server/.env` depuis `.env.example`
   (`JWT_SECRET`, `FREE_MODE_TOKEN`, `HOST=127.0.0.1`, `PORT`…).
2. `cd v1/server && npm ci --omit=dev`, `cd ../client && npm ci && npm run build`.
3. `pm2 start src/index.js --name private-clipboard` (cwd `v1/server`), `pm2 save`.
4. nginx : `v1/client/dist` en statique, `/api/` et `/socket.io/` (WebSocket)
   vers l'API ; `client_max_body_size 0` et `proxy_request_buffering off` sur
   `/api/clips` pour les gros fichiers.
5. Installer le script et le timer ci-dessus.

Les données restent dans `v1/server/data/` (ignoré par git), les pièces
jointes dans Nextcloud si `NEXTCLOUD_*` est configuré.
