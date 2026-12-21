import jwt from "jsonwebtoken";
import crypto from "node:crypto";

const SECRET = process.env.JWT_SECRET || ("dev-" + crypto.randomBytes(16).toString("hex"));
if (!process.env.JWT_SECRET) {
  console.warn("  ⚠ JWT_SECRET not set — using a temporary secret (sign-ins reset on restart). Set JWT_SECRET in production.");
}

export function signToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, name: user.name, email: user.email },
    SECRET,
    { expiresIn: "30d" }
  );
}

function readToken(req) {
  const h = req.headers.authorization || "";
  const t = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!t) return null;
  try { return jwt.verify(t, SECRET); } catch { return null; }
}

// Attach req.user if a valid token is present; never blocks.
export function authOptional(req, _res, next) {
  req.user = readToken(req);
  next();
}

export function requireAuth(req, res, next) {
  const u = readToken(req);
  if (!u) return res.status(401).json({ error: "Please sign in" });
  req.user = u;
  next();
}

export function requireAdmin(req, res, next) {
  const u = readToken(req);
  if (!u) return res.status(401).json({ error: "Please sign in" });
  if (u.role !== "admin") return res.status(403).json({ error: "Owner access required" });
  req.user = u;
  next();
}
