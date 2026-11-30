# Private Clipboard — v1

A small self-hosted "private clipboard": paste text or images from one machine
and copy them back from another. Clips are split into **Public** and **Private**
tabs, with live updates across open browsers.

This is a clean rewrite inspired by the original app:

- **client/** — React 18 + Vite + MUI (dark theme, `#544CFF` accent)
- **server/** — Node/Express + SQLite (`better-sqlite3`) + Socket.IO

### What changed vs. the original
- SQLite instead of MariaDB — a single file, nothing to install/configure.
- Login with a shared password → signed token (JWT). No hardcoded API keys.
- Parameterized SQL everywhere (no string concatenation / injection).
- Any file can be attached (images, PDF, archives…), served through short-lived signed links; only raster images and PDF are shown inline, everything else (SVG/HTML included) is a download.
- Files up to 200 MB by default (`MAX_FILE_MB`), or any size in **free mode** (token set in the settings dialog, `FREE_MODE_TOKEN`).
- **Private clips** are only listed (and live updates about them only sent) to browsers holding the token; without it the app shows public clips only, with a small daily quota per IP (`GUEST_*`, 3 clips a day by default, plus global ceilings), which the token holder can reset from the settings and a lockout after repeated failed logins.
- Optional **Nextcloud storage**: attachments are streamed in chunks to a Nextcloud folder over WebDAV (no local copy), so they sync to every Nextcloud client. Deleting a clip moves the file to the Nextcloud trash bin.
- Secrets live in `.env`, never in the code.

---

## Requirements

- Node.js 18+ (20 LTS recommended)
- On Ubuntu/WSL, building `better-sqlite3` needs basic build tools:
  ```bash
  sudo apt-get update && sudo apt-get install -y build-essential python3
  ```

## 1. Server

```bash
cd server
cp .env.example .env        # then edit it — set APP_PASSWORD and JWT_SECRET
npm install
npm run dev                 # dev (auto-reload) — or `npm start` for production
```

Generate a good `JWT_SECRET`:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

The API listens on `http://localhost:8000`. The SQLite database and uploaded
images are created under `server/data/` (git-ignored).

## 2. Client

```bash
cd client
npm install
npm run dev                 # http://localhost:5173
```

The Vite dev server proxies `/api` and `/socket.io` to the server on `:8000`,
so no extra configuration is needed. Log in with the `APP_PASSWORD` you set.

### Production build
```bash
cd client
npm run build               # outputs static files to client/dist/
```

---

## Deploying on WSL Ubuntu (outline)

You chose to handle the reverse proxy yourself; here is the shape of it:

1. **Server**: run `npm start` in `server/` (ideally under a process manager like
   `pm2` or a `systemd` service) so the API stays up on `:8000`.
2. **Client**: `npm run build`, then serve `client/dist/` as static files.
3. **Reverse proxy** (nginx/Caddy): serve `client/dist` at `/`, and forward
   `/api` and `/socket.io` (with WebSocket upgrade) to `http://localhost:8000`.
   Because the frontend uses relative URLs, no rebuild is needed per domain.
4. Set `CORS_ORIGIN` in `server/.env` to your real domain once it's public.

> Serving the client and API from the same origin behind one proxy is the
> simplest setup and avoids any CORS configuration.

---

## API reference

| Method | Path                 | Auth | Body / Query                         | Returns |
|--------|----------------------|------|--------------------------------------|---------|
| POST   | `/api/login`         | no   | `{ password }`                       | `{ token }` |
| GET    | `/api/clips`         | yes  | `?access=public\|private`            | `Clip[]` |
| POST   | `/api/clips`         | yes  | `{ content, imagesrc?, private }`    | `Clip` |
| DELETE | `/api/clips/:id`     | yes  | —                                    | `{ id }` |
| POST   | `/api/upload`        | yes  | multipart `image`                    | `{ imagesrc }` |
| GET    | `/api/images/:name`  | yes  | header token or `?token=`            | image file |

`Clip = { id, content, imagesrc, time, private }`.
Auth is a Bearer token in the `Authorization` header (images also accept a
`?token=` query param so `<img>` tags work).
