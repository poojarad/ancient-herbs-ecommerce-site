import { Router } from "express";
import express from "express";
import { constructWebhookEvent } from "../payment.js";
import { query } from "../db.js";
import { pushNotification } from "../notify.js";
import { broadcast } from "../events.js";

const router = Router();

// POST /api/webhooks/stripe — needs the raw body for signature verification.
router.post("/stripe", express.raw({ type: "application/json" }), async (req, res) => {
  let event;
  try {
    event = constructWebhookEvent(req.body, req.headers["stripe-signature"]);
  } catch (e) {
    console.error("Stripe webhook verification failed:", e.message);
    return res.status(400).send("Webhook signature verification failed");
  }
  try {
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const orderId = event.data.object.metadata?.order_id || event.data.object.client_reference_id;
      if (orderId) {
        const { rows } = await query("UPDATE orders SET payment_status = 'paid' WHERE id = $1 AND payment_status <> 'paid' RETURNING id", [orderId]);
        if (rows.length) { await pushNotification("order", `Payment received for ${orderId}.`, orderId); broadcast("orders:changed", { id: orderId }); }
      }
    }
  } catch (e) {
    console.error("Stripe webhook handling error:", e.message);
  }
  res.json({ received: true });
});

export default router;
