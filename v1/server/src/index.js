require("dotenv").config();

const path = require("path");
const fs = require("fs");
const http = require("http");
const crypto = require("crypto");
const { pipeline } = require("stream");

const express = require("express");
const cors = require("cors");
const multer = require("multer");
const { Server } = require("socket.io");

const { db, FILES_DIR } = require("./db");
const { createNextcloud } = require("./nextcloud");
const { signFile, verifyFileSig, newDeleteKey, deleteKeyMatches } = require("./auth");
const guard = require("./guard");
const members = require("./members");

const PORT = Number(process.env.PORT) || 8000;
const HOST = process.env.HOST || "0.0.0.0";
const MAX_FILE_MB = Number(process.env.MAX_FILE_MB) || 200;
// Owner token: no size limit, private clips, no guest quota (see guard.js).
const FREE_MODE_TOKEN = guard.OWNER_TOKEN;
const FILE_URL_TTL = 6 * 3600; // signed file links stay valid 6 h (renewed on every list)
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";
const corsOptions = {
  origin: CORS_ORIGIN === "*" ? "*" : CORS_ORIGIN.split(",").map((s) => s.trim()),
};

const nc =
  process.env.NEXTCLOUD_URL && process.env.NEXTCLOUD_USER && process.env.NEXTCLOUD_APP_PASSWORD
    ? createNextcloud({
        url: process.env.NEXTCLOUD_URL,
        user: process.env.NEXTCLOUD_USER,
        password: process.env.NEXTCLOUD_APP_PASSWORD,
        dir: (process.env.NEXTCLOUD_DIR || "Private Clipboard").replace(/^\/+|\/+$/g, ""),
        connectHost: process.env.NEXTCLOUD_CONNECT_HOST || undefined,
      })
    : null;

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", "loopback"); // nginx on 127.0.0.1
const server = http.createServer(app);
server.requestTimeout = 0; // big uploads in free mode can take longer than Node's 5 min default
const io = new Server(server, { cors: corsOptions });

app.use(cors(corsOptions));
app.use(express.json({ limit: "512kb" }));

// ---------------------------------------------------------------------------
// File types
// ---------------------------------------------------------------------------
// Only these (raster images, videos, PDF) are ever displayed inline, with a
// Content-Type chosen by the server (never the one sent by the browser) and
// nosniff. Everything else, SVG and HTML included, is served as an opaque
// download, so an uploaded file can never run script on this origin.
const IMAGE_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
};
const VIDEO_TYPES = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".ogv": "video/ogg",
  ".mov": "video/quicktime",
};
const INLINE_TYPES = { ...IMAGE_TYPES, ...VIDEO_TYPES, ".pdf": "application/pdf" };

function kindOf(storedName) {
  const ext = path.extname(storedName).toLowerCase();
  if (IMAGE_TYPES[ext]) return "image";
  if (VIDEO_TYPES[ext]) return "video";
  if (ext === ".pdf") return "pdf";
  return "file";
}

function safeExt(originalName) {
  const ext = path.extname(originalName || "").toLowerCase();
  return /^\.[a-z0-9]{1,10}$/.test(ext) ? ext : "";
}

/** File name acceptable for Nextcloud and for Content-Disposition. */
function cleanName(name) {
  const cleaned = path
    .basename(String(name || ""))
    .replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, "_")
    .replace(/^[\s.]+|\s+$/g, "")
    .slice(0, 200);
  return cleaned || "fichier";
}

function contentDisposition(type, filename) {
  const ascii = filename.replace(/[^\x20-\x7e]|["\\%]/g, "_");
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

const isFreeMode = guard.isOwner;

class Forbidden extends Error {}

const isPrivateValue = (p) => p === true || p === 1 || p === "1" || p === "true";

// Width/height sent by the client for images and videos: a positive integer or nothing.
const mediaDim = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 && n <= 100000 ? n : null;
};

// ---------------------------------------------------------------------------
// Prepared statements
// ---------------------------------------------------------------------------
const COLS = "id, content, imagesrc, filename, size, time, private, storage, remote_path, width, height, delete_hash, batch";
const q = {
  listAll: db.prepare(`SELECT ${COLS} FROM clips ORDER BY time DESC`),
  listByPrivate: db.prepare(`SELECT ${COLS} FROM clips WHERE private = ? ORDER BY time DESC`),
  getById: db.prepare(`SELECT ${COLS} FROM clips WHERE id = ?`),
  getByStored: db.prepare(`SELECT ${COLS} FROM clips WHERE imagesrc = ?`),
  insert: db.prepare(
    `INSERT INTO clips (content, imagesrc, filename, size, time, private, storage, remote_path, width, height, delete_hash, batch)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ),
  remove: db.prepare("DELETE FROM clips WHERE id = ?"),
};

function fileInfo(row) {
  if (!row.imagesrc) return null;
  const stored = row.imagesrc;
  const { exp, sig } = signFile(stored, FILE_URL_TTL);
  const url = `/api/files/${encodeURIComponent(stored)}?exp=${exp}&sig=${sig}`;
  let size = row.size;
  if (size == null && row.storage !== "nextcloud") {
    try {
      size = fs.statSync(path.join(FILES_DIR, path.basename(stored))).size;
    } catch {
      size = null;
    }
  }
  const inNextcloud = row.storage === "nextcloud" && nc;
  const kind = kindOf(stored);
  const media = (kind === "image" || kind === "video") && row.width > 0 && row.height > 0;
  return {
    name: row.filename || stored,
    size,
    kind,
    width: media ? row.width : null,
    height: media ? row.height : null,
    url,
    downloadUrl: `${url}&dl=1`,
    nextcloud: inNextcloud ? { path: row.remote_path, folderUrl: nc.folderWebUrl(row.remote_path) } : null,
  };
}

function rowToClip(row) {
  return {
    id: row.id,
    content: row.content || "",
    time: row.time,
    private: !!row.private,
    file: fileInfo(row),
    batch: row.batch || null,
  };
}

// ---------------------------------------------------------------------------
// Uploads
// ---------------------------------------------------------------------------
// Every file gets a random key (used in its URL); the original name is kept
// in the database and, with Nextcloud, as the visible file name there.
function storageKey(originalName) {
  return `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${safeExt(originalName)}`;
}

function fixName(file) {
  // busboy hands non-ASCII names over as latin1
  file.originalname = Buffer.from(file.originalname, "latin1").toString("utf8");
}

const diskStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, FILES_DIR),
  filename: (req, file, cb) => {
    fixName(file);
    cb(null, storageKey(file.originalname));
  },
});

// Streams straight to Nextcloud (no copy on the local disk).
const nextcloudStorage = {
  _handleFile(req, file, cb) {
    fixName(file);
    const name = cleanName(file.originalname);
    const priv = isPrivateValue((req.body || {}).private);
    if (priv && !guard.isOwner(req)) return cb(new Forbidden());
    const sub = priv ? "Privé" : "Public";
    nc.uploadStream(file.stream, sub, name).then(
      (r) => cb(null, { filename: storageKey(name), size: r.size, remotePath: r.remotePath, ncName: r.name }),
      (err) => cb(err)
    );
  },
  _removeFile(req, file, cb) {
    if (!file.remotePath) return cb(null);
    nc.remove(file.remotePath).then(
      () => cb(null),
      () => cb(null)
    );
  },
};

const storage = nc ? nextcloudStorage : diskStorage;
const uploadLimited = multer({
  storage,
  limits: { fileSize: MAX_FILE_MB * 1024 * 1024, files: 1, fields: 5 },
});
const uploadFree = multer({ storage, limits: { files: 1, fields: 5 } });

function uploadOptionalFile(req, res, next) {
  // owner, or a personal token while "Sans limite" is on: no size limit
  const upload = isFreeMode(req) || (members.memberOf(req) && guard.memberUnlocked()) ? uploadFree : uploadLimited;
  upload.single("file")(req, res, (err) => {
    if (!err) return next();
    if (err instanceof Forbidden) return res.status(403).json({ error: "Clips privés : token requis" });
    if (err.code === "LIMIT_FILE_SIZE" || err.truncated) {
      return res.status(413).json({ error: `Fichier trop gros (${MAX_FILE_MB} Mo max hors mode libre)` });
    }
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: "Envoi du fichier refusé" });
    }
    console.error("upload failed:", err.message);
    return res.status(502).json({ error: nc ? "Envoi vers Nextcloud impossible" : "Envoi impossible" });
  });
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.get("/api/health", (req, res) => res.json({ ok: true }));

// Upload limits for this client (free-mode token in the X-Free-Token header).
app.get("/api/limits", guard.guestRequests, (req, res) => {
  const free = isFreeMode(req);
  const member = free ? null : members.memberOf(req);
  res.json({
    maxBytes: free || (member && guard.memberUnlocked()) ? null : MAX_FILE_MB * 1024 * 1024,
    freeMode: free,
    owner: free,
    member: !!member,
    memberLabel: member ? member.label : null,
    memberCap: guard.LIMITS.memberClipsPerDay,
    memberClipsToday: members.clipsToday(member),
    membersUnlockedUntil: guard.memberUnlockedUntil(),
    guest: guard.guestStatus(req),
    freeModeAvailable: !!FREE_MODE_TOKEN,
    tokenRejected: !free && !member && !!(req.headers["x-free-token"] || req.headers["x-access-token"]),
    storage: nc ? "nextcloud" : "local",
    nextcloudUrl: nc ? nc.rootWebUrl : null,
  });
});

// Owner only: reset the guests' daily quota.
app.post("/api/guest-quota/reset", (req, res) => {
  if (!guard.isOwner(req)) return res.status(403).json({ error: "Token requis" });
  guard.resetToday();
  res.json(guard.guestStatus(req));
});

// Owner only: lift the per-minute cap of personal tokens for N minutes (0 = restore it).
app.post("/api/members-unlock", (req, res) => {
  if (!guard.isOwner(req)) return res.status(403).json({ error: "Token requis" });
  const minutes = Number((req.body || {}).minutes);
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 24 * 60) {
    return res.status(400).json({ error: "Durée entre 0 et 1440 minutes" });
  }
  res.json({ membersUnlockedUntil: guard.setMemberUnlock(minutes) });
});

// Owner only: personal tokens (members.js). The token itself is returned once, on creation.
app.get("/api/access-tokens", (req, res) => {
  if (!guard.isOwner(req)) return res.status(403).json({ error: "Token requis" });
  res.json(members.listMembers());
});

app.post("/api/access-tokens", (req, res) => {
  if (!guard.isOwner(req)) return res.status(403).json({ error: "Token requis" });
  const label = typeof (req.body || {}).label === "string" ? req.body.label.trim().slice(0, 60) : "";
  if (!label) return res.status(400).json({ error: "Donne un nom à ce jeton" });
  res.status(201).json(members.createMember(label));
});

app.delete("/api/access-tokens/:id", (req, res) => {
  if (!guard.isOwner(req)) return res.status(403).json({ error: "Token requis" });
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || !members.revokeMember(id)) return res.status(404).json({ error: "Jeton introuvable ou déjà révoqué" });
  res.json({ ok: true });
});

// List clips, optionally filtered by access=public|private.
// Private clips are only listed for the owner token.
app.get("/api/clips", guard.guestRequests, (req, res) => {
  const { access } = req.query;
  const owner = guard.isOwner(req);
  if (access === "private" && !owner) return res.status(403).json({ error: "Clips privés : token requis" });
  let rows;
  if (access === "private") rows = q.listByPrivate.all(1);
  else if (access === "public" || !owner) rows = q.listByPrivate.all(0);
  else rows = q.listAll.all();
  res.json(rows.map(rowToClip));
});

// Create a clip: JSON {content, private} or multipart (content, private, then file).
app.post("/api/clips", guard.guestRequests, guard.guestClipQuota, uploadOptionalFile, async (req, res) => {
  const body = req.body || {};
  const content = typeof body.content === "string" ? body.content : "";
  const isPrivate = isPrivateValue(body.private) ? 1 : 0;
  const batch = typeof body.batch === "string" && body.batch.trim() ? body.batch.trim().slice(0, 64) : null;
  const file = req.file || null;

  if (isPrivate && !guard.isOwner(req)) {
    // "private" sent after the file: drop what was uploaded.
    if (file && file.remotePath) nc.remove(file.remotePath).catch(() => {});
    else if (file && file.path) fs.rm(file.path, () => {});
    return res.status(403).json({ error: "Clips privés : token requis" });
  }
  req.guestBytes = file ? file.size || 0 : Buffer.byteLength(content);
  req.guestHasFile = !!file;

  if (!content.trim() && !file) {
    return res.status(400).json({ error: "Un clip doit contenir un texte ou un fichier" });
  }

  // The Nextcloud folder is chosen while the file streams in: if the client
  // sent the "private" field after the file, move it to the right folder.
  if (file && file.remotePath) {
    try {
      file.remotePath = await nc.moveTo(file.remotePath, isPrivate ? "Privé" : "Public");
      file.ncName = path.posix.basename(file.remotePath);
    } catch (err) {
      console.error("nextcloud move failed:", err.message);
    }
  }

  // Guests get a key to delete their own clip later (the owner can delete anything).
  const del = guard.isOwner(req) ? null : newDeleteKey();
  const info = q.insert.run(
    content,
    file ? file.filename : null,
    file ? (file.ncName || cleanName(file.originalname)) : null,
    file ? file.size : null,
    new Date().toISOString(),
    isPrivate,
    file ? (file.remotePath ? "nextcloud" : "local") : null,
    file && file.remotePath ? file.remotePath : null,
    file ? mediaDim(body.width) : null,
    file ? mediaDim(body.height) : null,
    del ? del.hash : null,
    batch
  );
  const clip = rowToClip(q.getById.get(info.lastInsertRowid));
  if (del) clip.deleteKey = del.key;
  req.guestCreated = true;
  members.countClip(members.memberOf(req));

  notify(isPrivate);
  res.status(201).json(clip);
});

// Delete a clip (and its file, if any: Nextcloud keeps it in its trash bin).
app.delete("/api/clips/:id", guard.guestRequests, guard.guestDelete, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "Bad id" });

  const row = q.getById.get(id);
  if (!row || (row.private && !guard.isOwner(req))) return res.status(404).json({ error: "Not found" });
  if (!guard.isOwner(req) && !deleteKeyMatches(req.headers["x-delete-key"], row.delete_hash)) {
    return res.status(403).json({ error: "Seul l'auteur du clip (ou le token) peut le supprimer" });
  }

  if (row.storage === "nextcloud" && row.remote_path && nc) {
    try {
      await nc.remove(row.remote_path);
    } catch (err) {
      console.error("nextcloud delete failed:", err.message);
      return res.status(502).json({ error: "Suppression dans Nextcloud impossible" });
    }
  } else if (row.imagesrc) {
    fs.rm(path.join(FILES_DIR, path.basename(row.imagesrc)), () => {});
  }
  q.remove.run(id);

  notify(row.private);
  res.json({ id });
});

function setFileHeaders(res, row, name, download) {
  const inlineType = INLINE_TYPES[path.extname(name).toLowerCase()];
  const asDownload = download || !inlineType;
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Accept-Ranges", "bytes");
  // Signed link, no cookies: any origin may load it (sandboxed pages send origin "null").
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (inlineType !== "application/pdf") {
    // The PDF viewer needs to run; anything else must never execute.
    // 'self' so a media document can load its own URL (direct links to videos/images).
    res.setHeader("Content-Security-Policy", "default-src 'self'; sandbox");
  }
  res.setHeader("Content-Type", asDownload ? "application/octet-stream" : inlineType);
  res.setHeader(
    "Content-Disposition",
    contentDisposition(asDownload ? "attachment" : "inline", row.filename || name)
  );
}

// Serve a file through a signed link (see auth.signFile).
app.get("/api/files/:name", async (req, res) => {
  const name = path.basename(req.params.name); // no path traversal
  if (!verifyFileSig(name, req.query.exp, req.query.sig)) return res.status(403).end();

  const row = q.getByStored.get(name);
  if (!row) return res.status(404).end();
  const download = req.query.dl === "1";

  if (row.storage === "nextcloud") {
    if (!nc || !row.remote_path) return res.status(404).end();
    let upstream;
    let clientGone = false;
    res.once("close", () => {
      clientGone = true;
      if (upstream) upstream.destroy();
    });
    try {
      upstream = await nc.download(row.remote_path, req.headers.range);
    } catch (err) {
      console.error("nextcloud download failed:", err.message);
      return res.status(502).end();
    }
    // The browser often aborts media requests (video seeking, range probing),
    // possibly while we were waiting for Nextcloud: never leave the upstream
    // response paused, it would hold a pooled socket forever.
    if (clientGone || res.destroyed || req.destroyed) {
      upstream.destroy();
      return undefined;
    }
    if (upstream.statusCode !== 200 && upstream.statusCode !== 206) {
      upstream.resume();
      // 404: renamed, moved or deleted in Nextcloud.
      return res.status(upstream.statusCode === 404 ? 404 : 502).end();
    }
    res.status(upstream.statusCode);
    setFileHeaders(res, row, name, download);
    for (const h of ["content-length", "content-range", "accept-ranges", "last-modified", "etag"]) {
      if (upstream.headers[h]) res.setHeader(h, upstream.headers[h]);
    }
    // pipeline destroys both sides when either one closes or fails.
    pipeline(upstream, res, () => {});
    return undefined;
  }

  const file = path.join(FILES_DIR, name);
  if (!fs.existsSync(file)) return res.status(404).end();
  setFileHeaders(res, row, name, download);
  res.sendFile(file, { cacheControl: false, lastModified: true });
  return undefined;
});

// ---------------------------------------------------------------------------
// Socket.IO — live-update channel
// ---------------------------------------------------------------------------
// Changes to private clips are only announced to owner sockets.
io.use((socket, next) => {
  const auth = socket.handshake.auth || {};
  if (guard.tokenIsOwner(auth.freeToken)) socket.join("owner");
  return next();
});

function notify(isPrivate) {
  if (isPrivate) io.to("owner").emit("update");
  else io.emit("update");
}

server.listen(PORT, HOST, () => {
  console.log(
    `private-clipboard API listening on http://${HOST}:${PORT} (files: ${nc ? "nextcloud" : "local"}, ` +
      `limit ${MAX_FILE_MB} MB, free mode ${FREE_MODE_TOKEN ? "on" : "off"})`
  );
});
