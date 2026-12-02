// Protection against abuse for clients without the owner token ("guests").
//
// Limits are counted per client IP (req.ip: nginx on 127.0.0.1 passes the
// real address in X-Forwarded-For, "trust proxy" is set to loopback), plus a
// few global ceilings so that many IPs together still cannot fill the disk.
// The owner (valid token in X-Free-Token) is never limited, and neither is a
// member holding a personal token (members.js), so an attack can exhaust the
// guests' quota but never lock the owner or a member out.
const crypto = require("crypto");
const { db } = require("./db");
const members = require("./members");

const num = (name, def) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v >= 0 ? v : def;
};

const LIMITS = {
  // per IP
  clipsPerMin: num("GUEST_CLIPS_PER_MIN", 3),
  memberClipsPerDay: num("MEMBER_CLIPS_PER_DAY", 10), // per personal token
  clipsPerDay: num("GUEST_CLIPS_PER_DAY", 3), // text clips
  filesPerDay: num("GUEST_FILES_PER_DAY", 3), // clips with a file
  parallelUploads: num("GUEST_PARALLEL_UPLOADS", 2),
  requestsPerMin: num("GUEST_REQUESTS_PER_MIN", 300),
  deletesPerMin: num("GUEST_DELETES_PER_MIN", 30),
  // all guests together
  totalClipsPerDay: num("GUEST_TOTAL_CLIPS_PER_DAY", 100),
  totalBytesPerDay: num("GUEST_TOTAL_MB_PER_DAY", 2048) * 1024 * 1024,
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
/** Owner or holder of a personal token: neither is subject to the guest quotas. */
const isUnlimited = (req) => isOwner(req) || !!members.memberOf(req);

/** Client address; IPv6 clients are grouped by /64 (one subscriber's prefix). */
function clientKey(req) {
  let ip = String(req.ip || req.socket.remoteAddress || "?").replace(/^::ffff:/, "");
  if (ip.includes(":")) {
    // Expand "::" so that the first four groups are the /64 prefix.
    const [head, tail = ""] = ip.split("::");
    const h = head ? head.split(":") : [];
    const t = ip.includes("::") && tail ? tail.split(":") : [];
    const groups = ip.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
    if (groups.length === 8) {
      ip = groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(":") + "::/64";
    }
  }
  return ip;
}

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
if (!db.prepare("PRAGMA table_info(guest_usage)").all().some((c) => c.name === "ip")) {
  db.exec("ALTER TABLE guest_usage ADD COLUMN ip TEXT");
}
if (!db.prepare("PRAGMA table_info(guest_usage)").all().some((c) => c.name === "file")) {
  db.exec("ALTER TABLE guest_usage ADD COLUMN file INTEGER NOT NULL DEFAULT 0");
}
const DAY = 24 * 3600 * 1000;
const q = {
  all: db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS bytes FROM guest_usage WHERE time > ?"),
  byIp: db.prepare(
    `SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS bytes, COALESCE(SUM(file), 0) AS files
     FROM guest_usage WHERE time > ? AND ip = ?`
  ),
  ips: db.prepare("SELECT COUNT(DISTINCT ip) AS n FROM guest_usage WHERE time > ?"),
  add: db.prepare("INSERT INTO guest_usage (time, bytes, ip, file) VALUES (?, ?, ?, ?)"),
  setDone: db.prepare("UPDATE guest_usage SET bytes = ?, file = ? WHERE id = ?"),
  remove: db.prepare("DELETE FROM guest_usage WHERE id = ?"),
  resetDay: db.prepare("DELETE FROM guest_usage WHERE time >= ?"),
  prune: db.prepare("DELETE FROM guest_usage WHERE time < ?"),
};

function startOfDay() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function usage(ip) {
  const day = startOfDay();
  const mine = q.byIp.get(day, ip);
  const minute = q.byIp.get(Date.now() - 60 * 1000, ip);
  const total = q.all.get(day);
  return {
    clipsToday: mine.n - mine.files,
    filesToday: mine.files,
    bytesToday: mine.bytes,
    clipsLastMinute: minute.n,
    total,
  };
}

// ---------------------------------------------------------------------------
// In-memory sliding windows, per IP (requests, deletes).
// ---------------------------------------------------------------------------
function windowCounter(windowMs) {
  const byKey = new Map();
  const trim = (hits) => {
    const from = Date.now() - windowMs;
    while (hits.length && hits[0] <= from) hits.shift();
    return hits;
  };
  return {
    count(key) {
      const hits = byKey.get(key);
      return hits ? trim(hits).length : 0;
    },
    hit(key) {
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(Date.now());
    },
    retryAfter(key) {
      const hits = byKey.get(key);
      return hits && hits.length ? Math.max(1, Math.ceil((hits[0] + windowMs - Date.now()) / 1000)) : 1;
    },
    sweep() {
      for (const [key, hits] of byKey) if (!trim(hits).length) byKey.delete(key);
    },
  };
}
const requests = windowCounter(60 * 1000);
const deletes = windowCounter(60 * 1000);
const uploadsInFlight = new Map();

setInterval(() => {
  q.prune.run(Date.now() - 2 * DAY);
  requests.sweep();
  deletes.sweep();
}, 10 * 60 * 1000).unref();

function tooMany(res, error, retryAfter) {
  if (retryAfter) res.setHeader("Retry-After", String(retryAfter));
  return res.status(429).json({ error });
}

const lastWarn = new Map();
function warn(what, ip) {
  // At most one line a minute per kind of limit in the PM2 log.
  if (Date.now() - (lastWarn.get(what) || 0) < 60 * 1000) return;
  lastWarn.set(what, Date.now());
  console.warn(`[guard] guest limit reached: ${what} (${ip})`);
}

const untilMidnight = () => Math.ceil((startOfDay() + DAY - Date.now()) / 1000);
const mb = (bytes) => Math.round(bytes / 1048576);

/** All guest API calls (signed file links are not counted). */
function guestRequests(req, res, next) {
  if (isUnlimited(req)) return next();
  const ip = clientKey(req);
  if (requests.count(ip) >= LIMITS.requestsPerMin) {
    warn("requests per minute", ip);
    return tooMany(res, "Trop de requêtes, réessaie dans un instant", requests.retryAfter(ip));
  }
  requests.hit(ip);
  return next();
}

/** Before creating a clip: per-minute, per-day, volume and parallel uploads. */
function guestClipQuota(req, res, next) {
  if (isOwner(req)) return next();
  const member = members.memberOf(req);
  if (member) {
    // A personal token has its own daily cap instead of the guests' quotas.
    if (!memberUnlocked() && members.clipsToday(member) >= LIMITS.memberClipsPerDay) {
      warn("member clips per day", member.label);
      return tooMany(
        res,
        `Limite atteinte : ${LIMITS.memberClipsPerDay} clips par jour avec ce jeton, remise à zéro à minuit`,
        untilMidnight()
      );
    }
    return next();
  }
  const ip = clientKey(req);
  const u = usage(ip);
  if (u.clipsLastMinute >= LIMITS.clipsPerMin) {
    warn("clips per minute", ip);
    return tooMany(res, `Limite atteinte : ${LIMITS.clipsPerMin} clips par minute sans token`, 60);
  }
  const isUpload = /multipart\//i.test(req.headers["content-type"] || "");
  if (isUpload && u.filesToday >= LIMITS.filesPerDay) {
    warn("files per day", ip);
    return tooMany(
      res,
      `Limite atteinte : ${LIMITS.filesPerDay} fichiers par jour sans token, remise à zéro à minuit`,
      untilMidnight()
    );
  }
  if (!isUpload && u.clipsToday >= LIMITS.clipsPerDay) {
    warn("clips per day", ip);
    return tooMany(
      res,
      `Limite atteinte : ${LIMITS.clipsPerDay} textes par jour sans token, remise à zéro à minuit`,
      untilMidnight()
    );
  }
  if (u.total.n >= LIMITS.totalClipsPerDay) {
    warn("total clips per day", ip);
    return tooMany(res, "Trop de clips envoyés aujourd'hui sans token (tous visiteurs confondus), réessaie demain", untilMidnight());
  }
  const announced = Number(req.headers["content-length"]) || 0;
  if (u.total.bytes + announced > LIMITS.totalBytesPerDay) {
    warn("total bytes per day", ip);
    const left = Math.max(0, LIMITS.totalBytesPerDay - u.total.bytes);
    return tooMany(
      res,
      `Volume du jour sans token épuisé (${mb(LIMITS.totalBytesPerDay)} Mo par jour pour tous les visiteurs, ` +
        `${mb(left)} Mo restants)`,
      untilMidnight()
    );
  }
  const inFlight = uploadsInFlight.get(ip) || 0;
  if (isUpload && inFlight >= LIMITS.parallelUploads) {
    warn("parallel uploads", ip);
    return tooMany(res, "Trop d'envois en cours, réessaie dans un instant", 5);
  }

  // Reserve the announced size now (parallel uploads see it). Only a clip
  // actually created counts: a refused or aborted send does not use up one
  // of the few daily clips (requestsPerMin still caps retries).
  // A multipart request is counted as a file until we know (the file arrives last).
  const id = q.add.run(Date.now(), announced, ip, isUpload ? 1 : 0).lastInsertRowid;
  if (isUpload) uploadsInFlight.set(ip, inFlight + 1);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    if (isUpload) {
      const n = (uploadsInFlight.get(ip) || 1) - 1;
      if (n > 0) uploadsInFlight.set(ip, n);
      else uploadsInFlight.delete(ip);
    }
    if (req.guestCreated) q.setDone.run(req.guestBytes || 0, req.guestHasFile ? 1 : 0, id);
    else q.remove.run(id);
  };
  res.on("finish", finish);
  res.on("close", finish);
  return next();
}

function guestDelete(req, res, next) {
  if (isUnlimited(req)) return next();
  const ip = clientKey(req);
  if (deletes.count(ip) >= LIMITS.deletesPerMin) {
    warn("deletes per minute", ip);
    return tooMany(res, `Limite atteinte : ${LIMITS.deletesPerMin} suppressions par minute sans token`, deletes.retryAfter(ip));
  }
  deletes.hit(ip);
  return next();
}

// Owner action: lift the per-minute cap of personal tokens for a while (0 = back
// to the cap now). Kept in memory: a restart puts the cap back.
let memberUnlockedUntil = 0;
const memberUnlocked = () => Date.now() < memberUnlockedUntil;
function setMemberUnlock(minutes) {
  memberUnlockedUntil = minutes > 0 ? Date.now() + minutes * 60 * 1000 : 0;
  return memberUnlockedUntil;
}

/** Owner action: forget today's guest usage (every IP). */
function resetToday() {
  const n = q.resetDay.run(startOfDay()).changes;
  console.log(`[guard] guest quota reset by the owner (${n} entries)`);
}

function guestStatus(req) {
  const u = usage(clientKey(req));
  return {
    ip: clientKey(req),
    clipsToday: u.clipsToday,
    clipsPerDay: LIMITS.clipsPerDay,
    filesToday: u.filesToday,
    filesPerDay: LIMITS.filesPerDay,
    clipsPerMin: LIMITS.clipsPerMin,
    totalClipsToday: u.total.n,
    totalClipsPerDay: LIMITS.totalClipsPerDay,
    totalBytesToday: u.total.bytes,
    totalBytesPerDay: LIMITS.totalBytesPerDay,
    guestIpsToday: q.ips.get(startOfDay()).n,
  };
}

module.exports = {
  OWNER_TOKEN,
  LIMITS,
  isOwner,
  isUnlimited,
  tokenIsOwner,
  guestRequests,
  guestClipQuota,
  guestDelete,
  guestStatus,
  resetToday,
  setMemberUnlock,
  memberUnlocked,
  memberUnlockedUntil: () => (memberUnlocked() ? memberUnlockedUntil : 0),
};
