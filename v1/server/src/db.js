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

module.exports = { db, DATA_DIR, IMAGES_DIR };
