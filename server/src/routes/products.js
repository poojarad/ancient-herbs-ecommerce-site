import { Router } from "express";
import crypto from "node:crypto";
import { query } from "../db.js";
import { broadcast } from "../events.js";
import { pushNotification } from "../notify.js";
import { CATEGORIES } from "../constants.js";

const router = Router();

const serialize = (r) => ({
  id: r.id,
  name: r.name,
  latin: r.latin,
  category: r.category,
  description: r.description,
  unit: r.unit,
  price: r.price,
  stock: r.stock,
  reorderPoint: r.reorder_point,
  createdAt: r.created_at,
});

// GET /api/products?category=&q=
router.get("/", async (req, res, next) => {
  try {
    const { category, q } = req.query;
    const where = ["active = TRUE"];
    const params = [];
    if (category && category !== "All") {
      params.push(category);
      where.push(`category = $${params.length}`);
    }
    if (q) {
      params.push(`%${q}%`);
      const i = params.length;
      where.push(`(name ILIKE $${i} OR latin ILIKE $${i} OR description ILIKE $${i} OR category ILIKE $${i})`);
    }
    const { rows } = await query(
      `SELECT * FROM products WHERE ${where.join(" AND ")} ORDER BY created_at ASC, name ASC`,
      params
    );
    res.json(rows.map(serialize));
  } catch (e) { next(e); }
});

// GET /api/products/:id
router.get("/:id", async (req, res, next) => {
  try {
    const { rows } = await query("SELECT * FROM products WHERE id = $1", [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Product not found" });
    res.json(serialize(rows[0]));
  } catch (e) { next(e); }
});

// POST /api/products  (back office: add product)
router.post("/", async (req, res, next) => {
  try {
    const { name, latin = "", category, description = "", unit = "unit", price, stock = 0 } = req.body || {};
    if (!name || !category) return res.status(400).json({ error: "name and category are required" });
    if (!CATEGORIES.includes(category)) return res.status(400).json({ error: "unknown category" });
    const priceN = Number(price), stockN = Math.max(0, Math.floor(Number(stock) || 0));
    if (!(priceN > 0)) return res.status(400).json({ error: "price must be a positive number" });

    const id = crypto.randomUUID().slice(0, 8);
    const reorder = Math.max(5, Math.round(stockN * 0.25));
    const { rows } = await query(
      `INSERT INTO products (id, name, latin, category, description, unit, price, stock, reorder_point)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [id, name.trim(), latin.trim(), category, description.trim() || "House-milled apothecary material.", unit.trim() || "unit", Math.round(priceN), stockN, reorder]
    );
    await pushNotification("stock", `New product added: ${name.trim()}.`);
    broadcast("products:changed", { id });
    res.status(201).json(serialize(rows[0]));
  } catch (e) { next(e); }
});

// PATCH /api/products/:id  (update stock / price / reorder point)
router.patch("/:id", async (req, res, next) => {
  try {
    const fields = [];
    const params = [];
    for (const [key, col] of Object.entries({ stock: "stock", price: "price", reorderPoint: "reorder_point" })) {
      if (req.body[key] != null) {
        params.push(Math.max(0, Math.floor(Number(req.body[key]) || 0)));
        fields.push(`${col} = $${params.length}`);
      }
    }
    if (!fields.length) return res.status(400).json({ error: "nothing to update" });
    params.push(req.params.id);
    const { rows } = await query(
      `UPDATE products SET ${fields.join(", ")} WHERE id = $${params.length} RETURNING *`,
      params
    );
    if (!rows.length) return res.status(404).json({ error: "Product not found" });
    const p = rows[0];
    if (req.body.stock != null && p.stock <= p.reorder_point) {
      await pushNotification("stock", `Low stock: ${p.name} at ${p.stock} ${p.unit}.`);
    }
    broadcast("products:changed", { id: p.id });
    res.json(serialize(p));
  } catch (e) { next(e); }
});

// POST /api/products/:id/restock  { amount }
router.post("/:id/restock", async (req, res, next) => {
  try {
    const amount = Math.max(1, Math.floor(Number(req.body?.amount) || 25));
    const { rows } = await query(
      "UPDATE products SET stock = stock + $1 WHERE id = $2 RETURNING *",
      [amount, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Product not found" });
    broadcast("products:changed", { id: rows[0].id });
    res.json(serialize(rows[0]));
  } catch (e) { next(e); }
});

export default router;
