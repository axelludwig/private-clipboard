const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "insecure-dev-secret";
const TOKEN_TTL = process.env.TOKEN_TTL || "30d";
const APP_PASSWORD = process.env.APP_PASSWORD || "";

const sha256 = (s) => crypto.createHash("sha256").update(String(s)).digest();

/** Issue a signed token for a correct password. */
function createToken() {
  return jwt.sign({ role: "user" }, JWT_SECRET, { expiresIn: TOKEN_TTL });
}

/** Constant-time password check. */
function passwordIsValid(password) {
  if (typeof password !== "string" || !password || !APP_PASSWORD) return false;
  return crypto.timingSafeEqual(sha256(password), sha256(APP_PASSWORD));
}

/** Token from the Authorization header only (never from the URL: it would end up in logs). */
function extractToken(req) {
  const header = req.headers.authorization || "";
  return header.startsWith("Bearer ") ? header.slice(7) : null;
}

/** Verify a raw token string. Returns the payload or null. */
function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

/** Express middleware: rejects unauthenticated requests with 401. */
function requireAuth(req, res, next) {
  const token = extractToken(req);
  const payload = token && verifyToken(token);
  if (!payload) return res.status(401).json({ error: "Unauthorized" });
  req.user = payload;
  next();
}

// --- Signed file URLs --------------------------------------------------------
// <img src>, "open in a new tab" and downloads cannot send an Authorization
// header, so the API hands out short-lived URLs signed for one file only.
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

module.exports = {
  createToken,
  passwordIsValid,
  verifyToken,
  requireAuth,
  signFile,
  verifyFileSig,
};
