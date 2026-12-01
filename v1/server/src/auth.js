const crypto = require("crypto");

// No login any more: the public clipboard is open to everyone, guests are held
// back by the per-IP quotas of guard.js and only the owner token (X-Free-Token)
// unlocks private clips. JWT_SECRET now only signs file links.
const JWT_SECRET = process.env.JWT_SECRET || "insecure-dev-secret";

// --- Signed file URLs --------------------------------------------------------
// <img src>, "open in a new tab" and downloads cannot send headers, so the API
// hands out short-lived URLs signed for one file only.
function fileSignature(name, exp) {
  return crypto
    .createHmac("sha256", JWT_SECRET)
    .update(`file:${name}:${exp}`)
    .digest("base64url");
}

// The expiry is rounded up to the hour so a file keeps the same URL across list
// refreshes: the browser cache is reused and media are not reloaded (or videos
// reset) on every update. Links stay valid between ttl and ttl + 1 h.
const SIGN_BUCKET = 3600;
function signFile(name, ttlSeconds) {
  const exp = Math.ceil((Date.now() / 1000 + ttlSeconds) / SIGN_BUCKET) * SIGN_BUCKET;
  return { exp, sig: fileSignature(name, exp) };
}

function verifyFileSig(name, exp, sig) {
  const expNum = Number(exp);
  if (!Number.isInteger(expNum) || expNum < Date.now() / 1000) return false;
  if (typeof sig !== "string") return false;
  const expected = Buffer.from(fileSignature(name, expNum));
  const given = Buffer.from(sig);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

// --- Delete keys -------------------------------------------------------------
// A guest gets a random key with each clip it creates (kept by its browser);
// only that key, or the owner token, can delete the clip. The database keeps
// a SHA-256 of it.
const hashKey = (key) => crypto.createHash("sha256").update(String(key)).digest("hex");

function newDeleteKey() {
  const key = crypto.randomBytes(24).toString("base64url");
  return { key, hash: hashKey(key) };
}

function deleteKeyMatches(given, hash) {
  if (typeof given !== "string" || !given || typeof hash !== "string" || !hash) return false;
  const a = Buffer.from(hashKey(given));
  const b = Buffer.from(hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = {
  signFile,
  verifyFileSig,
  newDeleteKey,
  deleteKeyMatches,
};
