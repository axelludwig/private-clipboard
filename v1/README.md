# Private Clipboard — v1

A small self-hosted "private clipboard": paste text or images from one machine
and copy them back from another. Clips are split into **Public** and **Private**
tabs, with live updates across open browsers.

This is a clean rewrite inspired by the original app:

- **client/** — React 18 + Vite + MUI (dark theme, `#544CFF` accent)
- **server/** — Node/Express + SQLite (`better-sqlite3`) + Socket.IO

### What changed vs. the original
- SQLite instead of MariaDB — a single file, nothing to install/configure.
- No login: public clips are open to everyone, guests are held back by per-IP quotas. A guest can only delete the clips its own browser created (random delete key kept in localStorage, SHA-256 in the database); the owner token can delete anything.
- Parameterized SQL everywhere (no string concatenation / injection).
- Any file can be attached (images, PDF, archives…), served through short-lived signed links; only raster images and PDF are shown inline, everything else (SVG/HTML included) is a download.
- Files up to 25 MB for guests (`MAX_FILE_MB`), or any size in **free mode** (token set in the settings dialog, `FREE_MODE_TOKEN`).
- **Private clips** are only listed (and live updates about them only sent) to browsers holding the token; without it the app shows public clips only, with a small daily quota per IP (`GUEST_*`, 3 files and 3 texts a day by default, plus global ceilings), which the token holder can reset from the settings.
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
cp .env.example .env        # then edit it — set JWT_SECRET (and FREE_MODE_TOKEN)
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
so no extra configuration is needed.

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

| Method | Path                       | Body / Query                                   | Returns |
|--------|----------------------------|------------------------------------------------|---------|
| GET    | `/api/limits`              | —                                              | limits and guest quota |
| GET    | `/api/clips`               | `?access=public\|private` (private: token)     | `Clip[]` |
| POST   | `/api/clips`               | JSON `{ content, private }` or multipart `file` | `Clip` (+ `deleteKey` for guests) |
| DELETE | `/api/clips/:id`           | header `X-Delete-Key` (or the token)           | `{ id }` |
| POST   | `/api/guest-quota/reset`   | token only                                     | guest quota |
| GET    | `/api/files/:name`         | `?exp&sig` (signed link from the clip)         | file |

No login. The owner token goes in the `X-Free-Token` header.
