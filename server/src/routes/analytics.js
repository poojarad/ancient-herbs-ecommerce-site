import { Router } from "express";
import { query } from "../db.js";
import { requireAdmin } from "../auth.js";
import { STATUSES } from "../constants.js";

const router = Router();
router.use(requireAdmin);

function sinceFor(days) {
  const n = Math.floor(Number(days));
  if (!n || n <= 0) return new Date("1970-01-01T00:00:00Z"); // all time
  return new Date(Date.now() - n * 86400000);
}

// GET /api/analytics?days=30
router.get("/", async (req, res, next) => {
  try {
    const days = req.query.days != null ? Math.floor(Number(req.query.days)) : 30;
    const since = sinceFor(days);

    const [totals, units, cogsRow, byDay, byCategory, topProducts, statusRows, coupons, custAgg, regUsers, newUsers] = await Promise.all([
      query(`SELECT COUNT(*)::int orders, COALESCE(SUM(total),0)::int revenue, COALESCE(SUM(discount),0)::int discounts
               FROM orders WHERE placed_at >= $1`, [since]),
      query(`SELECT COALESCE(SUM(i.qty),0)::int units
               FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.placed_at >= $1`, [since]),
      query(`SELECT COALESCE(SUM(i.qty * p.cost),0)::int cogs
               FROM order_items i JOIN orders o ON o.id = i.order_id JOIN products p ON p.id = i.product_id
               WHERE o.placed_at >= $1 AND p.cost IS NOT NULL`, [since]),
      query(`SELECT to_char(date_trunc('day', placed_at),'YYYY-MM-DD') d, COUNT(*)::int orders, COALESCE(SUM(total),0)::int revenue
               FROM orders WHERE placed_at >= $1 GROUP BY d ORDER BY d`, [since]),
      query(`SELECT COALESCE(p.category,'Other') category, SUM(i.qty)::int units, SUM(i.qty*i.price)::int revenue
               FROM order_items i JOIN orders o ON o.id = i.order_id
               LEFT JOIN products p ON p.id = i.product_id
               WHERE o.placed_at >= $1 GROUP BY category ORDER BY revenue DESC`, [since]),
      query(`SELECT i.name, SUM(i.qty)::int units, SUM(i.qty*i.price)::int revenue
               FROM order_items i JOIN orders o ON o.id = i.order_id
               WHERE o.placed_at >= $1 GROUP BY i.name ORDER BY revenue DESC LIMIT 10`, [since]),
      query(`SELECT status, COUNT(*)::int count FROM orders WHERE placed_at >= $1 GROUP BY status`, [since]),
      query(`SELECT coupon_code code, COUNT(*)::int uses, COALESCE(SUM(discount),0)::int discount
               FROM orders WHERE coupon_code IS NOT NULL AND placed_at >= $1 GROUP BY coupon_code ORDER BY discount DESC`, [since]),
      query(`SELECT
               COUNT(*) FILTER (WHERE user_id IS NULL)::int guest_orders,
               (SELECT COUNT(*) FROM (SELECT user_id FROM orders WHERE user_id IS NOT NULL AND placed_at >= $1 GROUP BY user_id HAVING COUNT(*) >= 2) t)::int repeat
             FROM orders WHERE placed_at >= $1`, [since]),
      query(`SELECT COUNT(*)::int n FROM users WHERE role = 'customer'`),
      query(`SELECT COUNT(*)::int n FROM users WHERE role = 'customer' AND created_at >= $1`, [since]),
    ]);

    const t = totals.rows[0];
    const orders = t.orders;
    const aov = orders ? Math.round(t.revenue / orders) : 0;
    const cogs = cogsRow.rows[0].cogs;
    const grossProfit = t.revenue - cogs;
    const marginPct = t.revenue ? Math.round((grossProfit / t.revenue) * 100) : 0;

    // Fill a continuous day series for a fixed window.
    let series = byDay.rows;
    if (days > 0) {
      const map = new Map(byDay.rows.map((r) => [r.d, r]));
      series = [];
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
        const r = map.get(d);
        series.push({ d, orders: r ? r.orders : 0, revenue: r ? r.revenue : 0 });
      }
    }

    res.json({
      days,
      totals: { orders, revenue: t.revenue, discounts: t.discounts, aov, units: units.rows[0].units, cogs, grossProfit, marginPct },
      byDay: series,
      byCategory: byCategory.rows,
      topProducts: topProducts.rows,
      statusCounts: statusRows.rows.map((r) => ({ status: r.status, label: STATUSES[r.status], count: r.count })),
      coupons: coupons.rows,
      customers: {
        registered: regUsers.rows[0].n,
        newInRange: newUsers.rows[0].n,
        repeat: custAgg.rows[0].repeat,
        guestOrders: custAgg.rows[0].guest_orders,
      },
    });
  } catch (e) { next(e); }
});

/* ---- CSV exports ---- */
const csvCell = (v) => {
  v = v == null ? "" : String(v);
  return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
};
const toCsv = (headers, rows) => [headers.join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n");

router.get("/orders.csv", async (req, res, next) => {
  try {
    const since = sinceFor(req.query.days != null ? req.query.days : 0);
    const { rows } = await query(
      `SELECT o.*, COALESCE(SUM(i.qty),0)::int items
         FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
        WHERE o.placed_at >= $1 GROUP BY o.id ORDER BY o.placed_at DESC`, [since]
    );
    const csv = toCsv(
      ["Order ID", "Placed", "Customer", "City", "Phone", "Status", "Items", "Subtotal", "Discount", "Coupon", "Shipping", "Total", "Payment"],
      rows.map((o) => [o.id, new Date(o.placed_at).toISOString(), o.customer_name, o.city, o.phone, STATUSES[o.status], o.items, o.subtotal, o.discount, o.coupon_code || "", o.shipping, o.total, o.payment_status])
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="ancient-herbs-orders.csv"');
    res.send(csv);
  } catch (e) { next(e); }
});

router.get("/products.csv", async (_req, res, next) => {
  try {
    const { rows } = await query("SELECT * FROM products WHERE active = TRUE ORDER BY category, name");
    const csv = toCsv(
      ["Name", "Botanical", "Category", "Unit", "Price", "Stock", "Reorder at", "Sizes"],
      rows.map((p) => [p.name, p.latin, p.category, p.unit, p.price, p.stock, p.reorder_point, p.sizes || ""])
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="ancient-herbs-products.csv"');
    res.send(csv);
  } catch (e) { next(e); }
});

export default router;
