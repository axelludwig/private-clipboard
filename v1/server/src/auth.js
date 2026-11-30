const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "insecure-dev-secret";
const TOKEN_TTL = process.env.TOKEN_TTL || "30d";
const APP_PASSWORD = process.env.APP_PASSWORD || "";

/** Issue a signed token for a correct password. */
function createToken() {
  return jwt.sign({ role: "user" }, JWT_SECRET, { expiresIn: TOKEN_TTL });
}

/** Returns true if the supplied password matches the configured one. */
function passwordIsValid(password) {
  return typeof password === "string" && password.length > 0 && password === APP_PASSWORD;
}

/** Extract a token from the Authorization header or the ?token= query param. */
function extractToken(req) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) return header.slice(7);
  if (typeof req.query.token === "string") return req.query.token;
  return null;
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
  if (!payload) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  req.user = payload;
  next();
}

module.exports = {
  createToken,
  passwordIsValid,
  verifyToken,
  requireAuth,
};
