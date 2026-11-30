require("dotenv").config();

const path = require("path");
const fs = require("fs");
const http = require("http");
const crypto = require("crypto");

const express = require("express");
const cors = require("cors");
const multer = require("multer");
const { Server } = require("socket.io");

const { db, IMAGES_DIR } = require("./db");
const {
  createToken,
  passwordIsValid,
  verifyToken,
  requireAuth,
} = require("./auth");

const PORT = Number(process.env.PORT) || 8000;
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";
const corsOptions = {
  origin: CORS_ORIGIN === "*" ? "*" : CORS_ORIGIN.split(",").map((s) => s.trim()),
};

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: corsOptions });

app.use(cors(corsOptions));
app.use(express.json());

// ---------------------------------------------------------------------------
// Prepared statements
// ---------------------------------------------------------------------------
const CLIP_COLS = "id, content, imagesrc, mediatype, width, height, time, private";
const q = {
  listAll: db.prepare(`SELECT ${CLIP_COLS} FROM clips ORDER BY time DESC`),
  listByPrivate: db.prepare(`SELECT ${CLIP_COLS} FROM clips WHERE private = ? ORDER BY time DESC`),
  getById: db.prepare("SELECT * FROM clips WHERE id = ?"),
  insert: db.prepare(
    "INSERT INTO clips (content, imagesrc, mediatype, width, height, time, private) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ),
  remove: db.prepare("DELETE FROM clips WHERE id = ?"),
};

function rowToClip(row) {
  return {
    id: row.id,
    content: row.content,
    imagesrc: row.imagesrc || null,
    mediatype: row.mediatype || null,
    width: row.width || null,
    height: row.height || null,
    time: row.time,
    private: !!row.private,
  };
}

// ---------------------------------------------------------------------------
// Image uploads (stored on disk under data/images)
// ---------------------------------------------------------------------------
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, IMAGES_DIR),
  filename: (req, file, cb) => {
    const safe = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, "_");
    const unique = crypto.randomBytes(6).toString("hex");
    cb(null, `${Date.now()}-${unique}-${safe}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB
  fileFilter: (req, file, cb) =>
    cb(null, file.mimetype.startsWith("image/") || file.mimetype.startsWith("video/")),
});

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.get("/api/health", (req, res) => res.json({ ok: true }));

// Login: exchange the shared password for a token.
app.post("/api/login", (req, res) => {
  const { password } = req.body || {};
  if (!passwordIsValid(password)) {
    return res.status(401).json({ error: "Wrong password" });
  }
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

// Create a clip (text and/or an already-uploaded image filename).
app.post("/api/clips", requireAuth, (req, res) => {
  const content = typeof req.body.content === "string" ? req.body.content : "";
  const imagesrc = req.body.imagesrc ? String(req.body.imagesrc) : null;
  const isPrivate = req.body.private ? 1 : 0;
  const mediatype = imagesrc && typeof req.body.mediatype === "string" ? req.body.mediatype : null;
  const width = imagesrc && Number.isFinite(+req.body.width) ? Math.round(+req.body.width) : null;
  const height = imagesrc && Number.isFinite(+req.body.height) ? Math.round(+req.body.height) : null;

  if (!content.trim() && !imagesrc) {
    return res.status(400).json({ error: "A clip needs text or an image" });
  }

  const time = new Date().toISOString();
  const info = q.insert.run(content, imagesrc, mediatype, width, height, time, isPrivate);
  const clip = rowToClip(q.getById.get(info.lastInsertRowid));

  io.emit("update");
  res.status(201).json(clip);
});

// Delete a clip (and its image file, if any).
app.delete("/api/clips/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "Bad id" });

  const row = q.getById.get(id);
  if (!row) return res.status(404).json({ error: "Not found" });

  q.remove.run(id);
  if (row.imagesrc) {
    fs.rm(path.join(IMAGES_DIR, path.basename(row.imagesrc)), () => {});
  }

  io.emit("update");
  res.json({ id });
});

// Upload an image; returns the stored filename to attach to a clip.
app.post("/api/upload", requireAuth, upload.single("image"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No image uploaded" });
  res.status(201).json({ imagesrc: req.file.filename });
});

// Serve an uploaded image (auth via Authorization header or ?token=).
app.get("/api/images/:name", requireAuth, (req, res) => {
  const name = path.basename(req.params.name); // prevents path traversal
  const file = path.join(IMAGES_DIR, name);
  if (!fs.existsSync(file)) return res.status(404).end();
  res.sendFile(file);
});

// ---------------------------------------------------------------------------
// Socket.IO — authenticated live-update channel
// ---------------------------------------------------------------------------
io.use((socket, next) => {
  const token = socket.handshake.auth && socket.handshake.auth.token;
  if (token && verifyToken(token)) return next();
  next(new Error("Unauthorized"));
});

io.on("connection", (socket) => {
  socket.on("disconnect", () => {});
});

server.listen(PORT, () => {
  console.log(`private-clipboard API listening on http://localhost:${PORT}`);
  if (!process.env.APP_PASSWORD) {
    console.warn("WARNING: APP_PASSWORD is not set — login is effectively disabled.");
  }
});
