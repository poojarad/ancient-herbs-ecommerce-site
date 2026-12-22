import { Router } from "express";
import { query } from "../db.js";
import { requireAdmin } from "../auth.js";
import { STATUSES } from "../constants.js";

const router = Router();
router.use(requireAdmin);

const HIGH_VALUE = 2000;     // AED lifetime spend → "High value"
const INACTIVE_DAYS = 90;    // no orders in this many days → inactive

function decorate(c) {
  const orders = c.orders;
  const spent = c.spent;
  const lastOrderAt = c.last_order;
  let segment;
  if (orders === 0) segment = "No orders";
  else if (spent >= HIGH_VALUE) segment = "High value";
  else if (orders >= 2) segment = "Repeat";
  else segment = "New";
  const inactive = orders > 0 && lastOrderAt && (Date.now() - new Date(lastOrderAt).getTime()) > INACTIVE_DAYS * 86400000;
  return {
    id: c.id, name: c.name, email: c.email, phone: c.phone,
    createdAt: c.created_at, orders, spent, lastOrderAt: lastOrderAt || null,
    segment, inactive,
  };
}

// GET /api/customers  (admin list with LTV + segment)
router.get("/", async (_req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT u.id, u.name, u.email, u.phone, u.created_at,
              COUNT(o.id)::int orders,
              COALESCE(SUM(o.total),0)::int spent,
              MAX(o.placed_at) last_order
         FROM users u
         LEFT JOIN orders o ON o.user_id = u.id
        WHERE u.role = 'customer'
        GROUP BY u.id
        ORDER BY spent DESC, u.created_at DESC`
    );
    res.json(rows.map(decorate));
  } catch (e) { next(e); }
});

// GET /api/customers/:id  (profile + their orders)
router.get("/:id", async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT u.id, u.name, u.email, u.phone, u.created_at,
              COUNT(o.id)::int orders, COALESCE(SUM(o.total),0)::int spent, MAX(o.placed_at) last_order
         FROM users u LEFT JOIN orders o ON o.user_id = u.id
        WHERE u.id = $1 AND u.role = 'customer' GROUP BY u.id`, [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Customer not found" });
    const { rows: orders } = await query(
      `SELECT o.id, o.total, o.status, o.placed_at, COALESCE(SUM(i.qty),0)::int item_count
         FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
        WHERE o.user_id = $1 GROUP BY o.id ORDER BY o.placed_at DESC`, [req.params.id]
    );
    res.json({
      customer: decorate(rows[0]),
      orders: orders.map((o) => ({ id: o.id, total: o.total, status: o.status, statusLabel: STATUSES[o.status], placedAt: o.placed_at, itemCount: o.item_count })),
    });
  } catch (e) { next(e); }
});

export default router;
