// Personal tokens ("jetons personnels"): the owner hands one to a person, and
// that person's requests skip the guest quotas of guard.js (per-IP and global
// limits on clips, files, volume and requests). The owner (FREE_MODE_TOKEN) can
// list them, see when each was last used and how many clips it created, and
// revoke any of them; a revoked token is refused on the very next request.
//
// Only a SHA-256 of each token is stored, so the database alone cannot be used
// to sign in. A token is shown once, at creation.
const crypto = require("crypto");
const { db } = require("./db");

db.exec(`
  CREATE TABLE IF NOT EXISTS access_tokens (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    label     TEXT NOT NULL,
    hash      TEXT NOT NULL UNIQUE,
    created   INTEGER NOT NULL,
    last_used INTEGER,
    clips     INTEGER NOT NULL DEFAULT 0,
    revoked   INTEGER
  );
  -- one row per clip created with a token, for the daily cap
  CREATE TABLE IF NOT EXISTS access_clips (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    token_id INTEGER NOT NULL,
    time     INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS access_clips_token_time ON access_clips(token_id, time);
`);

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");
const TOUCH_EVERY = 5 * 60 * 1000; // last_used is written at most every 5 minutes

const startOfDay = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

const q = {
  byHash: db.prepare("SELECT id, label FROM access_tokens WHERE hash = ? AND revoked IS NULL"),
  touch: db.prepare("UPDATE access_tokens SET last_used = ? WHERE id = ? AND (last_used IS NULL OR last_used < ?)"),
  bump: db.prepare("UPDATE access_tokens SET clips = clips + 1 WHERE id = ?"),
  addClip: db.prepare("INSERT INTO access_clips (token_id, time) VALUES (?, ?)"),
  countToday: db.prepare("SELECT COUNT(*) AS n FROM access_clips WHERE token_id = ? AND time >= ?"),
  list: db.prepare("SELECT id, label, created, last_used, clips, revoked FROM access_tokens ORDER BY created DESC"),
  insert: db.prepare("INSERT INTO access_tokens (label, hash, created) VALUES (?, ?, ?)"),
  revoke: db.prepare("UPDATE access_tokens SET revoked = ? WHERE id = ? AND revoked IS NULL"),
};

/** The member for a presented token, or null (unknown or revoked). */
function findMember(given) {
  if (typeof given !== "string" || !given || given.length > 200) return null;
  const row = q.byHash.get(hashToken(given));
  if (!row) return null;
  const now = Date.now();
  q.touch.run(now, row.id, now - TOUCH_EVERY);
  return { id: row.id, label: row.label };
}

/**
 * Member of this request, read from X-Access-Token or X-Free-Token (the client
 * sends the token it has saved in both). Cached on the request.
 */
function memberOf(req) {
  if (req.member === undefined) {
    req.member = findMember(req.headers["x-access-token"]) || findMember(req.headers["x-free-token"]) || null;
  }
  return req.member;
}

function createMember(label) {
  const token = crypto.randomBytes(32).toString("base64url");
  const info = q.insert.run(label, hashToken(token), Date.now());
  return { id: Number(info.lastInsertRowid), label, token };
}

function listMembers() {
  return q.list.all().map((r) => ({
    id: r.id,
    label: r.label,
    created: r.created,
    lastUsed: r.last_used,
    clips: r.clips,
    revokedAt: r.revoked,
  }));
}

/** True when a token was revoked by this call. */
function revokeMember(id) {
  return q.revoke.run(Date.now(), id).changes > 0;
}

/** Clips created today (calendar day, server time) with this token. */
function clipsToday(member) {
  return member ? q.countToday.get(member.id, startOfDay()).n : 0;
}

function countClip(member) {
  if (!member) return;
  q.bump.run(member.id);
  q.addClip.run(member.id, Date.now());
}

module.exports = { memberOf, createMember, listMembers, revokeMember, clipsToday, countClip };
