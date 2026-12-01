const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");

const DATA_DIR = path.resolve(__dirname, "..", process.env.DATA_DIR || "data");
// Uploaded files (images, PDFs, anything). The folder keeps its historical name.
const FILES_DIR = path.join(DATA_DIR, "images");

fs.mkdirSync(FILES_DIR, { recursive: true, mode: 0o700 });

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

// Migration: original file name + size for attachments (imagesrc = stored name).
const columns = db.prepare("PRAGMA table_info(clips)").all().map((c) => c.name);
if (!columns.includes("filename")) db.exec("ALTER TABLE clips ADD COLUMN filename TEXT");
if (!columns.includes("size")) db.exec("ALTER TABLE clips ADD COLUMN size INTEGER");
// Where the file lives: NULL/'local' = data/images, 'nextcloud' = remote_path in Nextcloud.
if (!columns.includes("storage")) db.exec("ALTER TABLE clips ADD COLUMN storage TEXT");
if (!columns.includes("remote_path")) db.exec("ALTER TABLE clips ADD COLUMN remote_path TEXT");
// Intrinsic size of images/videos, measured by the client before upload, so the
// UI can reserve the exact space (no layout shift) while the media loads.
if (!columns.includes("width")) db.exec("ALTER TABLE clips ADD COLUMN width INTEGER");
if (!columns.includes("height")) db.exec("ALTER TABLE clips ADD COLUMN height INTEGER");
// SHA-256 of the delete key handed to the guest who created the clip (NULL: owner only).
if (!columns.includes("delete_hash")) db.exec("ALTER TABLE clips ADD COLUMN delete_hash TEXT");
// Batch id shared by the clips created in one multi-file send (NULL for older clips).
if (!columns.includes("batch")) db.exec("ALTER TABLE clips ADD COLUMN batch TEXT");

module.exports = { db, DATA_DIR, FILES_DIR };
