import { Router } from "express";
import { withTx, query } from "../db.js";
import { broadcast } from "../events.js";
import { pushNotification } from "../notify.js";
import { shippingFor } from "../constants.js";
import { charge, paymentProvider, createCheckoutSession, retrieveSession } from "../payment.js";
import { evaluateCoupon } from "../coupons-logic.js";
import { authOptional } from "../auth.js";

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
router.post("/", authOptional, async (req, res, next) => {
  try {
    const userId = req.user ? req.user.id : null;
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

      // A product may appear more than once (different sizes), so check stock on
      // the aggregate quantity per product.
      const needed = new Map();
      for (const it of items) {
        const p = byId.get(it.productId);
        const qty = Math.floor(Number(it.qty) || 0);
        if (!p) throw httpError(400, `Unknown product in cart`);
        if (qty <= 0) throw httpError(400, `Invalid quantity for ${p.name}`);
        needed.set(p.id, (needed.get(p.id) || 0) + qty);
      }
      for (const [pid, qty] of needed) {
        const p = byId.get(pid);
        if (p.stock < qty) throw httpError(409, `Only ${p.stock} ${p.unit} of ${p.name} left in stock`);
      }
      const lineItems = items.map((it) => ({
        product: byId.get(it.productId),
        qty: Math.floor(Number(it.qty) || 0),
        price: byId.get(it.productId).price, // price comes from DB, never the client
        size: it.size ? String(it.size).slice(0, 20) : null,
      }));

      const subtotal = lineItems.reduce((t, li) => t + li.price * li.qty, 0);

      // Coupon (optional) — re-validated server-side against the authoritative subtotal.
      let discount = 0, couponCode = null;
      const rawCode = String((req.body && req.body.couponCode) || "").trim().toUpperCase();
      if (rawCode) {
        const { rows: crows } = await client.query("SELECT * FROM coupons WHERE code = $1 FOR UPDATE", [rawCode]);
        const ev = evaluateCoupon(crows[0], subtotal);
        if (!ev.ok) throw httpError(400, ev.reason);
        discount = ev.discount;
        couponCode = rawCode;
      }

      const shipping = shippingFor(subtotal);
      const total = Math.max(0, subtotal - discount) + shipping;

      const id = genOrderId();
      const eta = new Date(Date.now() + 5 * 86400000);

      const payment = paymentProvider() === "stripe"
        ? { status: "pending", ref: "", provider: "stripe" }
        : await charge();

      await client.query(
        `INSERT INTO orders
          (id, customer_name, phone, email, address, city, pin, subtotal, shipping, total,
           status, payment_status, payment_ref, payment_provider, eta, coupon_code, discount, user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, 0, $11, $12, $13, $14, $15, $16, $17)`,
        [id, c.name.trim(), String(c.phone).trim(), (c.email || "").trim(), c.address.trim(), c.city.trim(),
         String(c.pin).trim(), subtotal, shipping, total, payment.status, payment.ref, payment.provider, eta, couponCode, discount, userId]
      );
      if (couponCode) await client.query("UPDATE coupons SET used_count = used_count + 1 WHERE code = $1", [couponCode]);
      await client.query(`INSERT INTO order_events (order_id, status) VALUES ($1, 0)`, [id]);

      for (const li of lineItems) {
        await client.query(
          `INSERT INTO order_items (order_id, product_id, name, unit, qty, price, size)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [id, li.product.id, li.product.name, li.product.unit, li.qty, li.price, li.size]
        );
        await client.query(`UPDATE products SET stock = stock - $1 WHERE id = $2`, [li.qty, li.product.id]);
      }

      return { id, subtotal, discount, couponCode, shipping, total, eta, payment, lineItems };
    });

    await pushNotification(
      "order",
      `Order ${result.id} placed — ${result.lineItems.length} item${result.lineItems.length > 1 ? "s" : ""}, AED ${result.total}.`,
      result.id
    );
    for (const li of result.lineItems) {
      if (li.product.stock - li.qty <= li.product.reorder_point) {
        await pushNotification("stock", `Low stock: ${li.product.name} down to ${li.product.stock - li.qty} ${li.product.unit}.`, result.id);
      }
    }
    broadcast("products:changed", {});
    broadcast("orders:changed", { id: result.id });

    // For Stripe, create a hosted Checkout Session and return its URL to redirect to.
    let checkoutUrl = null;
    if (result.payment.provider === "stripe") {
      try {
        const base = `${req.protocol}://${req.get("host")}`;
        const session = await createCheckoutSession({
          order: { id: result.id },
          lineItems: result.lineItems,
          discount: result.discount,
          shipping: result.shipping,
          successUrl: `${base}/?paid=${result.id}&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${base}/?canceled=1`,
        });
        await query("UPDATE orders SET payment_ref = $1 WHERE id = $2", [session.id, result.id]);
        checkoutUrl = session.url;
      } catch (err) {
        console.error("Stripe session error:", err.message);
        return res.status(502).json({ error: "Could not start payment. " + err.message });
      }
    }

    res.status(201).json({
      id: result.id,
      subtotal: result.subtotal,
      discount: result.discount,
      couponCode: result.couponCode,
      shipping: result.shipping,
      total: result.total,
      eta: result.eta,
      paymentStatus: result.payment.status,
      paymentRef: result.payment.ref,
      provider: result.payment.provider,
      checkoutUrl,
    });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

// GET /api/checkout/verify?session_id=...  (confirm a Stripe payment on return)
router.get("/verify", async (req, res, next) => {
  try {
    const sid = String(req.query.session_id || "");
    if (!sid) return res.status(400).json({ error: "session_id required" });
    const session = await retrieveSession(sid);
    const orderId = session.metadata?.order_id || session.client_reference_id || null;
    const paid = session.payment_status === "paid";
    if (paid && orderId) {
      const { rows } = await query("UPDATE orders SET payment_status = 'paid' WHERE id = $1 AND payment_status <> 'paid' RETURNING id", [orderId]);
      if (rows.length) await pushNotification("order", `Payment received for ${orderId}.`, orderId);
    }
    res.json({ orderId, paid });
  } catch (e) { next(e); }
});

export default router;
