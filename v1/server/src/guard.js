// Protection against abuse for clients without the owner token ("guests").
//
// Behind the Windows portproxy every client reaches nginx from the same
// address, so these limits are global (all guests together), not per IP.
// The owner (valid token in X-Free-Token) is never limited, so an attack
// can exhaust the guests' quota but never lock the owner out.
const crypto = require("crypto");
const { db } = require("./db");

const num = (name, def) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v >= 0 ? v : def;
};

const LIMITS = {
  clipsPerMin: num("GUEST_CLIPS_PER_MIN", 3),
  clipsPerDay: num("GUEST_CLIPS_PER_DAY", 3),
  bytesPerDay: num("GUEST_MB_PER_DAY", 2048) * 1024 * 1024,
  parallelUploads: num("GUEST_PARALLEL_UPLOADS", 3),
  requestsPerMin: num("GUEST_REQUESTS_PER_MIN", 300),
  deletesPerMin: num("GUEST_DELETES_PER_MIN", 30),
  loginFailsPerHour: num("LOGIN_FAILS_PER_HOUR", 20),
};

const OWNER_TOKEN = process.env.FREE_MODE_TOKEN || "";

/** True when the request carries the owner token (free mode + private clips). */
function tokenIsOwner(given) {
  if (!OWNER_TOKEN || typeof given !== "string" || !given) return false;
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(OWNER_TOKEN).digest();
  return crypto.timingSafeEqual(a, b);
}
const isOwner = (req) => tokenIsOwner(req.headers["x-free-token"]);

// ---------------------------------------------------------------------------
// Daily quota (calendar day, server time zone), kept in SQLite so a restart
// does not reset it. The owner can reset it for the day (resetToday).
// ---------------------------------------------------------------------------
db.exec(`
  CREATE TABLE IF NOT EXISTS guest_usage (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    time  INTEGER NOT NULL,
    bytes INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS guest_usage_time ON guest_usage(time);
`);
const DAY = 24 * 3600 * 1000;
const q = {
  since: db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS bytes FROM guest_usage WHERE time > ?"),
  add: db.prepare("INSERT INTO guest_usage (time, bytes) VALUES (?, ?)"),
  setBytes: db.prepare("UPDATE guest_usage SET bytes = ? WHERE id = ?"),
  remove: db.prepare("DELETE FROM guest_usage WHERE id = ?"),
  prune: db.prepare("DELETE FROM guest_usage WHERE time < ?"),
};
setInterval(() => q.prune.run(Date.now() - 2 * DAY), 3600 * 1000).unref();

function startOfDay() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function usage() {
  const now = Date.now();
  const day = q.since.get(startOfDay());
  const min = q.since.get(now - 60 * 1000);
  return { clipsToday: day.n, bytesToday: day.bytes, clipsLastMinute: min.n };
}

// ---------------------------------------------------------------------------
// In-memory sliding windows (requests, deletes, failed logins).
// ---------------------------------------------------------------------------
function windowCounter(windowMs) {
  let hits = [];
  return {
    count() {
      const from = Date.now() - windowMs;
      while (hits.length && hits[0] <= from) hits.shift();
      return hits.length;
    },
    hit() {
      hits.push(Date.now());
    },
    retryAfter() {
      return hits.length ? Math.max(1, Math.ceil((hits[0] + windowMs - Date.now()) / 1000)) : 1;
    },
  };
}
const requests = windowCounter(60 * 1000);
const deletes = windowCounter(60 * 1000);
const loginFails = windowCounter(3600 * 1000);
let uploadsInFlight = 0;

function tooMany(res, error, retryAfter) {
  if (retryAfter) res.setHeader("Retry-After", String(retryAfter));
  return res.status(429).json({ error });
}

let lastWarn = 0;
function warn(what) {
  // At most one line a minute in the PM2 log during an attack.
  if (Date.now() - lastWarn < 60 * 1000) return;
  lastWarn = Date.now();
  console.warn(`[guard] guest limit reached: ${what}`);
}

/** All guest API calls (signed file links are not counted). */
function guestRequests(req, res, next) {
  if (isOwner(req)) return next();
  if (requests.count() >= LIMITS.requestsPerMin) {
    warn("requests per minute");
    return tooMany(res, "Trop de requêtes, réessaie dans un instant", requests.retryAfter());
  }
  requests.hit();
  return next();
}

/** Before creating a clip: per-minute, per-day, volume and parallel uploads. */
function guestClipQuota(req, res, next) {
  if (isOwner(req)) return next();
  const u = usage();
  if (u.clipsLastMinute >= LIMITS.clipsPerMin) {
    warn("clips per minute");
    return tooMany(res, `Limite atteinte : ${LIMITS.clipsPerMin} clips par minute sans token`, 60);
  }
  if (u.clipsToday >= LIMITS.clipsPerDay) {
    warn("clips per day");
    const untilMidnight = Math.ceil((startOfDay() + DAY - Date.now()) / 1000);
    return tooMany(
      res,
      `Limite atteinte : ${LIMITS.clipsPerDay} clips par jour sans token (pour tout le monde), ` +
        "remise à zéro à minuit",
      untilMidnight
    );
  }
  const announced = Number(req.headers["content-length"]) || 0;
  if (u.bytesToday + announced > LIMITS.bytesPerDay) {
    warn("bytes per day");
    const left = Math.max(0, LIMITS.bytesPerDay - u.bytesToday);
    return tooMany(
      res,
      `Quota du jour sans token dépassé (${Math.round(LIMITS.bytesPerDay / 1048576)} Mo par jour, ` +
        `${Math.round(left / 1048576)} Mo restants)`,
      3600
    );
  }
  const isUpload = /multipart\//i.test(req.headers["content-type"] || "");
  if (isUpload && uploadsInFlight >= LIMITS.parallelUploads) {
    warn("parallel uploads");
    return tooMany(res, "Trop d'envois en cours, réessaie dans un instant", 5);
  }

  // Reserve the announced size now (parallel uploads see it), then keep the
  // real size once the request is over (0 if it failed).
  const id = q.add.run(Date.now(), announced).lastInsertRowid;
  if (isUpload) uploadsInFlight += 1;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    if (isUpload) uploadsInFlight -= 1;
    // Only a clip actually created counts (a refused or aborted send does not
    // use up one of the few daily clips; requestsPerMin still caps retries).
    if (req.guestCreated) q.setBytes.run(req.guestBytes || 0, id);
    else q.remove.run(id);
  };
  res.on("finish", finish);
  res.on("close", finish);
  return next();
}

function guestDelete(req, res, next) {
  if (isOwner(req)) return next();
  if (deletes.count() >= LIMITS.deletesPerMin) {
    warn("deletes per minute");
    return tooMany(res, `Limite atteinte : ${LIMITS.deletesPerMin} suppressions par minute sans token`, deletes.retryAfter());
  }
  deletes.hit();
  return next();
}

/** Brute-force guard on the shared password (the owner token bypasses it). */
const login = {
  blocked(req) {
    return !isOwner(req) && loginFails.count() >= LIMITS.loginFailsPerHour;
  },
  failed() {
    loginFails.hit();
    if (loginFails.count() >= LIMITS.loginFailsPerHour) warn("failed logins per hour");
  },
  retryAfter: () => loginFails.retryAfter(),
};

/** Owner action: forget today's guest usage (clips and bytes). */
function resetToday() {
  const n = db.prepare("DELETE FROM guest_usage WHERE time >= ?").run(startOfDay()).changes;
  console.log(`[guard] guest quota reset by the owner (${n} entries)`);
}

function guestStatus() {
  const u = usage();
  return {
    clipsToday: u.clipsToday,
    clipsPerDay: LIMITS.clipsPerDay,
    clipsPerMin: LIMITS.clipsPerMin,
    bytesToday: u.bytesToday,
    bytesPerDay: LIMITS.bytesPerDay,
  };
}

module.exports = {
  OWNER_TOKEN,
  LIMITS,
  isOwner,
  tokenIsOwner,
  guestRequests,
  guestClipQuota,
  guestDelete,
  guestStatus,
  resetToday,
  login,
};
