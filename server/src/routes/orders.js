import { Router } from "express";
import { query } from "../db.js";
import { broadcast } from "../events.js";
import { pushNotification } from "../notify.js";
import { STATUSES } from "../constants.js";
import { requireAdmin } from "../auth.js";

const router = Router();

async function loadOrder(id) {
  const { rows } = await query("SELECT * FROM orders WHERE id = $1", [id.toUpperCase()]);
  if (!rows.length) return null;
  const o = rows[0];
  const { rows: items } = await query("SELECT * FROM order_items WHERE order_id = $1 ORDER BY id", [o.id]);
  const { rows: events } = await query("SELECT status, at FROM order_events WHERE order_id = $1 ORDER BY status, at", [o.id]);
  return {
    id: o.id,
    customer: { name: o.customer_name, phone: o.phone, email: o.email, address: o.address, city: o.city, pin: o.pin },
    subtotal: o.subtotal,
    discount: o.discount,
    couponCode: o.coupon_code,
    shipping: o.shipping,
    total: o.total,
    status: o.status,
    statusLabel: STATUSES[o.status],
    paymentStatus: o.payment_status,
    provider: o.payment_provider,
    eta: o.eta,
    placedAt: o.placed_at,
    items: items.map((i) => ({ productId: i.product_id, name: i.name, unit: i.unit, qty: i.qty, price: i.price, size: i.size || null })),
    history: events.map((e) => ({ status: e.status, at: e.at })),
  };
}

// GET /api/orders  (back office list)
router.get("/", requireAdmin, async (_req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT o.*, COALESCE(SUM(i.qty),0)::int AS item_count
         FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
        GROUP BY o.id ORDER BY o.placed_at DESC`
    );
    res.json(rows.map((o) => ({
      id: o.id,
      customerName: o.customer_name,
      city: o.city,
      phone: o.phone,
      itemCount: o.item_count,
      total: o.total,
      status: o.status,
      statusLabel: STATUSES[o.status],
      paymentStatus: o.payment_status,
      placedAt: o.placed_at,
    })));
  } catch (e) { next(e); }
});

// GET /api/orders/:id  (tracking)
router.get("/:id", async (req, res, next) => {
  try {
    const order = await loadOrder(req.params.id);
    if (!order) return res.status(404).json({ error: "No order found with that ID" });
    res.json(order);
  } catch (e) { next(e); }
});

async function setStatus(id, target) {
  const { rows } = await query("SELECT status FROM orders WHERE id = $1", [id]);
  if (!rows.length) return null;
  const current = rows[0].status;
  target = Math.max(0, Math.min(STATUSES.length - 1, Math.floor(target)));
  if (target > current) {
    for (let s = current + 1; s <= target; s++) {
      await query("INSERT INTO order_events (order_id, status) VALUES ($1, $2)", [id, s]);
    }
  } else if (target < current) {
    await query("DELETE FROM order_events WHERE order_id = $1 AND status > $2", [id, target]);
  }
  await query("UPDATE orders SET status = $1 WHERE id = $2", [target, id]);
  return target;
}

// POST /api/orders/:id/advance
router.post("/:id/advance", requireAdmin, async (req, res, next) => {
  try {
    const id = req.params.id.toUpperCase();
    const { rows } = await query("SELECT status FROM orders WHERE id = $1", [id]);
    if (!rows.length) return res.status(404).json({ error: "Order not found" });
    if (rows[0].status >= STATUSES.length - 1) return res.json(await loadOrder(id));
    const next1 = await setStatus(id, rows[0].status + 1);
    await pushNotification("ship", `${id} is now ${STATUSES[next1].toLowerCase()}.`, id);
    broadcast("orders:changed", { id });
    res.json(await loadOrder(id));
  } catch (e) { next(e); }
});

// PATCH /api/orders/:id/status  { status }
router.patch("/:id/status", requireAdmin, async (req, res, next) => {
  try {
    const id = req.params.id.toUpperCase();
    const target = Number(req.body?.status);
    if (Number.isNaN(target)) return res.status(400).json({ error: "status (0-4) required" });
    const applied = await setStatus(id, target);
    if (applied == null) return res.status(404).json({ error: "Order not found" });
    await pushNotification("ship", `${id} status set to ${STATUSES[applied].toLowerCase()}.`, id);
    broadcast("orders:changed", { id });
    res.json(await loadOrder(id));
  } catch (e) { next(e); }
});

export default router;
