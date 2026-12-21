import { Router } from "express";
import { query } from "../db.js";
import { broadcast } from "../events.js";
import { STATUSES, CATEGORIES } from "../constants.js";

const router = Router();

// GET /api/notifications
router.get("/notifications", async (_req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT id, type, text, order_id AS "orderId", read, created_at AS "createdAt"
         FROM notifications ORDER BY created_at DESC LIMIT 40`
    );
    res.json(rows);
  } catch (e) { next(e); }
});

// POST /api/notifications/mark-read
router.post("/notifications/mark-read", async (_req, res, next) => {
  try {
    await query("UPDATE notifications SET read = TRUE WHERE read = FALSE");
    broadcast("notifications:read", {});
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// GET /api/stats  (back office overview)
router.get("/stats", async (_req, res, next) => {
  try {
    const [{ rows: p }, { rows: o }] = await Promise.all([
      query(`SELECT
                COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE stock > 0 AND stock <= reorder_point)::int AS low,
                COUNT(*) FILTER (WHERE stock <= 0)::int AS out
             FROM products WHERE active = TRUE`),
      query(`SELECT
                COUNT(*) FILTER (WHERE status < 4)::int AS open,
                COUNT(*)::int AS orders,
                COALESCE(SUM(total),0)::int AS revenue,
                COALESCE(SUM(discount),0)::int AS discounts
             FROM orders`),
    ]);
    res.json({
      products: p[0].total,
      lowStock: p[0].low,
      outOfStock: p[0].out,
      openOrders: o[0].open,
      totalOrders: o[0].orders,
      revenue: o[0].revenue,
      discountsGiven: o[0].discounts,
    });
  } catch (e) { next(e); }
});

// GET /api/config  (constants the client needs)
router.get("/config", (_req, res) => {
  res.json({ statuses: STATUSES, categories: CATEGORIES });
});

export default router;
