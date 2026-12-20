import { Router } from "express";
import { withTx } from "../db.js";
import { broadcast } from "../events.js";
import { pushNotification } from "../notify.js";
import { shippingFor } from "../constants.js";
import { charge } from "../payment.js";

const router = Router();

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function genOrderId() {
  return "AH-" + (10000 + Math.floor(Math.random() * 89999));
}

// POST /api/checkout
// body: { items: [{ productId, qty }], customer: { name, phone, email, address, city, pin } }
router.post("/", async (req, res, next) => {
  try {
    const { items, customer } = req.body || {};
    if (!Array.isArray(items) || items.length === 0)
      return res.status(400).json({ error: "Cart is empty" });

    const c = customer || {};
    const missing = ["name", "phone", "address", "city", "pin"].filter((k) => !String(c[k] || "").trim());
    if (missing.length) return res.status(400).json({ error: "Missing fields: " + missing.join(", ") });
    if (!/^[0-9+\-\s]{7,}$/.test(c.phone)) return res.status(400).json({ error: "Invalid phone number" });
    if (!/^[0-9]{5,6}$/.test(String(c.pin))) return res.status(400).json({ error: "Invalid PIN code" });

    const result = await withTx(async (client) => {
      // Lock the product rows so concurrent orders can't oversell.
      const ids = items.map((i) => i.productId);
      const { rows: products } = await client.query(
        `SELECT * FROM products WHERE id = ANY($1::text[]) FOR UPDATE`,
        [ids]
      );
      const byId = new Map(products.map((p) => [p.id, p]));

      const lineItems = [];
      for (const it of items) {
        const p = byId.get(it.productId);
        const qty = Math.floor(Number(it.qty) || 0);
        if (!p) throw httpError(400, `Unknown product in cart`);
        if (qty <= 0) throw httpError(400, `Invalid quantity for ${p.name}`);
        if (p.stock < qty) throw httpError(409, `Only ${p.stock} ${p.unit} of ${p.name} left in stock`);
        lineItems.push({ product: p, qty, price: p.price }); // price comes from DB, never the client
      }

      const subtotal = lineItems.reduce((t, li) => t + li.price * li.qty, 0);
      const shipping = shippingFor(subtotal);
      const total = subtotal + shipping;

      const id = genOrderId();
      const eta = new Date(Date.now() + 5 * 86400000);

      const payment = await charge({ amount: total, order: { id } });

      await client.query(
        `INSERT INTO orders
          (id, customer_name, phone, email, address, city, pin, subtotal, shipping, total,
           status, payment_status, payment_ref, payment_provider, eta)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, 0, $11, $12, $13, $14)`,
        [id, c.name.trim(), String(c.phone).trim(), (c.email || "").trim(), c.address.trim(), c.city.trim(),
         String(c.pin).trim(), subtotal, shipping, total, payment.status, payment.ref, payment.provider, eta]
      );
      await client.query(`INSERT INTO order_events (order_id, status) VALUES ($1, 0)`, [id]);

      for (const li of lineItems) {
        await client.query(
          `INSERT INTO order_items (order_id, product_id, name, unit, qty, price)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [id, li.product.id, li.product.name, li.product.unit, li.qty, li.price]
        );
        await client.query(`UPDATE products SET stock = stock - $1 WHERE id = $2`, [li.qty, li.product.id]);
      }

      return { id, subtotal, shipping, total, eta, payment, lineItems };
    });

    await pushNotification(
      "order",
      `Order ${result.id} placed — ${result.lineItems.length} item${result.lineItems.length > 1 ? "s" : ""}, ₹${result.total}.`,
      result.id
    );
    for (const li of result.lineItems) {
      if (li.product.stock - li.qty <= li.product.reorder_point) {
        await pushNotification("stock", `Low stock: ${li.product.name} down to ${li.product.stock - li.qty} ${li.product.unit}.`, result.id);
      }
    }
    broadcast("products:changed", {});
    broadcast("orders:changed", { id: result.id });

    res.status(201).json({
      id: result.id,
      subtotal: result.subtotal,
      shipping: result.shipping,
      total: result.total,
      eta: result.eta,
      paymentStatus: result.payment.status,
      paymentRef: result.payment.ref,
      provider: result.payment.provider,
    });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

export default router;
