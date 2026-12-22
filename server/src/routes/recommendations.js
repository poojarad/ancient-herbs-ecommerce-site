import { Router } from "express";
import { query } from "../db.js";

const router = Router();

const serialize = (r) => ({
  id: r.id, name: r.name, category: r.category, price: r.price, unit: r.unit,
  image: r.image || null, sizes: r.sizes ? r.sizes.split(",").map((s) => s.trim()).filter(Boolean) : [],
});

// GET /api/recommendations?ids=a,b&limit=6
// With ids: frequently-bought-together, then same-category related, then popular.
// Without ids: popular (bestsellers), then newest.
router.get("/", async (req, res, next) => {
  try {
    const limit = Math.min(12, Math.max(1, parseInt(req.query.limit, 10) || 6));
    const ids = String(req.query.ids || "").split(",").map((s) => s.trim()).filter(Boolean);
    const picked = [];
    const seen = new Set(ids);
    const take = (rows, idKey) => { for (const r of rows) { const id = r[idKey]; if (!seen.has(id)) { picked.push(id); seen.add(id); } } };

    if (ids.length) {
      take((await query(
        `SELECT i2.product_id pid, COUNT(*)::int score
           FROM order_items i1 JOIN order_items i2 ON i1.order_id = i2.order_id
          WHERE i1.product_id = ANY($1::text[]) AND i2.product_id <> ALL($1::text[])
          GROUP BY i2.product_id ORDER BY score DESC LIMIT 24`, [ids])).rows, "pid");
      if (picked.length < limit) {
        take((await query(
          `SELECT id FROM products
            WHERE active = TRUE AND stock > 0 AND id <> ALL($1::text[])
              AND category IN (SELECT category FROM products WHERE id = ANY($1::text[]))
            ORDER BY created_at DESC LIMIT 24`, [ids])).rows, "id");
      }
    }
    if (picked.length < limit) {
      take((await query(
        `SELECT i.product_id pid, SUM(i.qty)::int s FROM order_items i
          GROUP BY i.product_id ORDER BY s DESC LIMIT 24`)).rows, "pid");
    }
    if (picked.length < limit) {
      take((await query(`SELECT id FROM products WHERE active = TRUE AND stock > 0 ORDER BY created_at DESC LIMIT 24`)).rows, "id");
    }
    if (!picked.length) return res.json([]);

    const { rows } = await query(`SELECT * FROM products WHERE id = ANY($1::text[]) AND active = TRUE AND stock > 0`, [picked]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    res.json(picked.map((id) => byId.get(id)).filter(Boolean).slice(0, limit).map(serialize));
  } catch (e) { next(e); }
});

export default router;
