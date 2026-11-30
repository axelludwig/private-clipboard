const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");

const DATA_DIR = path.resolve(
  __dirname,
  "..",
  process.env.DATA_DIR || "data"
);
const IMAGES_DIR = path.join(DATA_DIR, "images");

// Make sure the data + images folders exist.
fs.mkdirSync(IMAGES_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, "clipboard.db"));
db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS clips (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    content  TEXT,
    imagesrc TEXT,
    time     TEXT NOT NULL,
    private  INTEGER NOT NULL DEFAULT 0
  );
`);

// Lightweight migration: add media metadata columns if they don't exist yet,
// so the UI can reserve space (no layout shift) and render videos.
const columns = db.prepare("PRAGMA table_info(clips)").all().map((c) => c.name);
if (!columns.includes("mediatype")) db.exec("ALTER TABLE clips ADD COLUMN mediatype TEXT");
if (!columns.includes("width")) db.exec("ALTER TABLE clips ADD COLUMN width INTEGER");
if (!columns.includes("height")) db.exec("ALTER TABLE clips ADD COLUMN height INTEGER");

module.exports = { db, DATA_DIR, IMAGES_DIR };
