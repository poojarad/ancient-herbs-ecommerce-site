import { Router } from "express";
import bcrypt from "bcryptjs";
import { query } from "../db.js";
import { signToken, requireAuth } from "../auth.js";

const router = Router();

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role });

// POST /api/auth/register  { name, email, phone?, password }
router.post("/register", async (req, res, next) => {
  try {
    const { name, email, phone = "", password } = req.body || {};
    if (!name || !email || !password) return res.status(400).json({ error: "Name, email and password are required" });
    if (String(password).length < 6) return res.status(400).json({ error: "Password must be at least 6 characters" });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email))) return res.status(400).json({ error: "Enter a valid email" });
    const hash = await bcrypt.hash(String(password), 10);
    try {
      const { rows } = await query(
        `INSERT INTO users (name, email, phone, password_hash) VALUES ($1,$2,$3,$4) RETURNING *`,
        [name.trim(), email.trim().toLowerCase(), String(phone).trim(), hash]
      );
      res.status(201).json({ token: signToken(rows[0]), user: publicUser(rows[0]) });
    } catch (err) {
      if (err.code === "23505") return res.status(409).json({ error: "An account with that email already exists" });
      throw err;
    }
  } catch (e) { next(e); }
});

// POST /api/auth/login  { email, password }
router.post("/login", async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: "Email and password are required" });
    const { rows } = await query("SELECT * FROM users WHERE email = $1", [String(email).trim().toLowerCase()]);
    const u = rows[0];
    if (!u || !(await bcrypt.compare(String(password), u.password_hash)))
      return res.status(401).json({ error: "Wrong email or password" });
    res.json({ token: signToken(u), user: publicUser(u) });
  } catch (e) { next(e); }
});

// GET /api/auth/me
router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query("SELECT * FROM users WHERE id = $1", [req.user.id]);
    if (!rows.length) return res.status(404).json({ error: "Not found" });
    res.json({ user: publicUser(rows[0]) });
  } catch (e) { next(e); }
});

// GET /api/auth/orders  (the signed-in customer's own orders)
router.get("/orders", requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT o.id, o.total, o.status, o.placed_at, COALESCE(SUM(i.qty),0)::int AS item_count
         FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
        WHERE o.user_id = $1 GROUP BY o.id ORDER BY o.placed_at DESC`,
      [req.user.id]
    );
    res.json(rows.map((o) => ({ id: o.id, total: o.total, status: o.status, itemCount: o.item_count, placedAt: o.placed_at })));
  } catch (e) { next(e); }
});

export default router;
