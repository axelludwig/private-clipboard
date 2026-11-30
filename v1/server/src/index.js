require("dotenv").config();

const path = require("path");
const fs = require("fs");
const http = require("http");
const crypto = require("crypto");

const express = require("express");
const cors = require("cors");
const multer = require("multer");
const { Server } = require("socket.io");

const { db, FILES_DIR } = require("./db");
const {
  createToken,
  passwordIsValid,
  verifyToken,
  requireAuth,
  signFile,
  verifyFileSig,
} = require("./auth");

const PORT = Number(process.env.PORT) || 8000;
const HOST = process.env.HOST || "0.0.0.0";
const MAX_FILE_MB = Number(process.env.MAX_FILE_MB) || 25;
const FILE_URL_TTL = 6 * 3600; // signed file links stay valid 6 h (renewed on every list)
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";
const corsOptions = {
  origin: CORS_ORIGIN === "*" ? "*" : CORS_ORIGIN.split(",").map((s) => s.trim()),
};

const app = express();
app.disable("x-powered-by");
const server = http.createServer(app);
const io = new Server(server, { cors: corsOptions });

app.use(cors(corsOptions));
app.use(express.json({ limit: "512kb" }));

// ---------------------------------------------------------------------------
// File types
// ---------------------------------------------------------------------------
// Only these (raster images, videos, PDF) are ever displayed inline, with a Content-Type chosen by the
// server (never the one sent by the browser) and nosniff. Everything else,
// SVG and HTML included, is served as an opaque download, so an uploaded
// file can never run script on this origin.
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

function contentDisposition(type, filename) {
  const ascii = filename.replace(/[^\x20-\x7e]|["\\%]/g, "_");
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

// ---------------------------------------------------------------------------
// Prepared statements
// ---------------------------------------------------------------------------
const COLS = "id, content, imagesrc, filename, size, time, private";
const q = {
  listAll: db.prepare(`SELECT ${COLS} FROM clips ORDER BY time DESC`),
  listByPrivate: db.prepare(`SELECT ${COLS} FROM clips WHERE private = ? ORDER BY time DESC`),
  getById: db.prepare(`SELECT ${COLS} FROM clips WHERE id = ?`),
  getByStored: db.prepare(`SELECT ${COLS} FROM clips WHERE imagesrc = ?`),
  insert: db.prepare(
    "INSERT INTO clips (content, imagesrc, filename, size, time, private) VALUES (?, ?, ?, ?, ?, ?)"
  ),
  remove: db.prepare("DELETE FROM clips WHERE id = ?"),
};

function fileInfo(row) {
  if (!row.imagesrc) return null;
  const stored = row.imagesrc;
  const { exp, sig } = signFile(stored, FILE_URL_TTL);
  const url = `/api/files/${encodeURIComponent(stored)}?exp=${exp}&sig=${sig}`;
  let size = row.size;
  if (size == null) {
    try {
      size = fs.statSync(path.join(FILES_DIR, path.basename(stored))).size;
    } catch {
      size = null;
    }
  }
  return {
    name: row.filename || stored,
    size,
    kind: kindOf(stored),
    url,
    downloadUrl: `${url}&dl=1`,
  };
}

function rowToClip(row) {
  return {
    id: row.id,
    content: row.content || "",
    time: row.time,
    private: !!row.private,
    file: fileInfo(row),
  };
}

// ---------------------------------------------------------------------------
// Uploads (stored on disk under data/images with a random name)
// ---------------------------------------------------------------------------
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, FILES_DIR),
  filename: (req, file, cb) => {
    // busboy hands non-ASCII names over as latin1
    file.originalname = Buffer.from(file.originalname, "latin1").toString("utf8");
    cb(null, `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${safeExt(file.originalname)}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_MB * 1024 * 1024, files: 1, fields: 5 },
});

function uploadOptionalFile(req, res, next) {
  upload.single("file")(req, res, (err) => {
    if (!err) return next();
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: `Fichier trop gros (${MAX_FILE_MB} Mo max)` });
    }
    return res.status(400).json({ error: "Envoi du fichier refusé" });
  });
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.get("/api/health", (req, res) => res.json({ ok: true }));

app.post("/api/login", (req, res) => {
  const { password } = req.body || {};
  if (!passwordIsValid(password)) return res.status(401).json({ error: "Wrong password" });
  res.json({ token: createToken() });
});

// List clips, optionally filtered by access=public|private.
app.get("/api/clips", requireAuth, (req, res) => {
  const { access } = req.query;
  let rows;
  if (access === "private") rows = q.listByPrivate.all(1);
  else if (access === "public") rows = q.listByPrivate.all(0);
  else rows = q.listAll.all();
  res.json(rows.map(rowToClip));
});

// Create a clip: JSON {content, private} or multipart (content, private, file).
app.post("/api/clips", requireAuth, uploadOptionalFile, (req, res) => {
  const body = req.body || {};
  const content = typeof body.content === "string" ? body.content : "";
  const p = body.private;
  const isPrivate = p === true || p === 1 || p === "1" || p === "true" ? 1 : 0;
  const file = req.file || null;

  if (!content.trim() && !file) {
    return res.status(400).json({ error: "Un clip doit contenir un texte ou un fichier" });
  }

  const filename = file ? path.basename(file.originalname || "fichier").slice(0, 255) : null;
  const info = q.insert.run(
    content,
    file ? file.filename : null,
    filename,
    file ? file.size : null,
    new Date().toISOString(),
    isPrivate
  );
  const clip = rowToClip(q.getById.get(info.lastInsertRowid));

  io.emit("update");
  res.status(201).json(clip);
});

// Delete a clip (and its file, if any).
app.delete("/api/clips/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "Bad id" });

  const row = q.getById.get(id);
  if (!row) return res.status(404).json({ error: "Not found" });

  q.remove.run(id);
  if (row.imagesrc) fs.rm(path.join(FILES_DIR, path.basename(row.imagesrc)), () => {});

  io.emit("update");
  res.json({ id });
});

// Serve a file through a signed link (see auth.signFile).
app.get("/api/files/:name", (req, res) => {
  const name = path.basename(req.params.name); // no path traversal
  if (!verifyFileSig(name, req.query.exp, req.query.sig)) return res.status(403).end();

  const row = q.getByStored.get(name);
  const file = path.join(FILES_DIR, name);
  if (!row || !fs.existsSync(file)) return res.status(404).end();

  const inlineType = INLINE_TYPES[path.extname(name).toLowerCase()];
  const download = req.query.dl === "1" || !inlineType;

  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (inlineType !== "application/pdf") {
    // The PDF viewer needs to run; anything else must never execute.
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  }
  res.setHeader("Content-Type", download ? "application/octet-stream" : inlineType);
  res.setHeader(
    "Content-Disposition",
    contentDisposition(download ? "attachment" : "inline", row.filename || name)
  );
  res.sendFile(file, { cacheControl: false, lastModified: true });
});

// ---------------------------------------------------------------------------
// Socket.IO — authenticated live-update channel
// ---------------------------------------------------------------------------
io.use((socket, next) => {
  const token = socket.handshake.auth && socket.handshake.auth.token;
  if (token && verifyToken(token)) return next();
  next(new Error("Unauthorized"));
});

server.listen(PORT, HOST, () => {
  console.log(`private-clipboard API listening on http://${HOST}:${PORT}`);
  if (!process.env.APP_PASSWORD) {
    console.warn("WARNING: APP_PASSWORD is not set — login is effectively disabled.");
  }
});
