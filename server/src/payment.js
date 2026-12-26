// Payment layer.
//
// Default "mock": the full order flow works with no keys and no real charges.
// Set PAYMENT_PROVIDER=stripe and STRIPE_SECRET_KEY to take real payments via
// Stripe Checkout (customers pay on Stripe's hosted page; no card data touches
// this server). AED is a 2-decimal currency, so amounts are sent in fils (x100).

import crypto from "node:crypto";
import Stripe from "stripe";

const PROVIDER = process.env.PAYMENT_PROVIDER || "mock";

let _stripe = null;
function stripeClient() {
  if (!process.env.STRIPE_SECRET_KEY) {
    const e = new Error("STRIPE_SECRET_KEY is not set");
    e.status = 500;
    throw e;
  }
  if (!_stripe) _stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  return _stripe;
}

export function paymentProvider() {
  return PROVIDER;
}

// Mock charge (instant success) — used when PROVIDER === "mock".
export async function charge() {
  return { status: "paid", ref: "mock_" + crypto.randomBytes(6).toString("hex"), provider: "mock" };
}

// Create a Stripe Checkout Session for an order. Returns { id, url }.
export async function createCheckoutSession({ order, lineItems, discount, shipping, successUrl, cancelUrl }) {
  const s = stripeClient();
  const line_items = lineItems.map((li) => ({
    price_data: {
      currency: "aed",
      product_data: { name: li.product.name + (li.size ? ` (${li.size})` : "") },
      unit_amount: Math.round(li.price * 100),
    },
    quantity: li.qty,
  }));
  if (shipping > 0) {
    line_items.push({ price_data: { currency: "aed", product_data: { name: "Shipping" }, unit_amount: shipping * 100 }, quantity: 1 });
  }
  const params = {
    mode: "payment",
    line_items,
    success_url: successUrl,
    cancel_url: cancelUrl,
    client_reference_id: order.id,
    metadata: { order_id: order.id },
  };
  if (discount > 0) {
    const coupon = await s.coupons.create({ amount_off: discount * 100, currency: "aed", duration: "once", name: "Discount" });
    params.discounts = [{ coupon: coupon.id }];
  }
  const session = await s.checkout.sessions.create(params);
  return { id: session.id, url: session.url };
}

export async function retrieveSession(sessionId) {
  return stripeClient().checkout.sessions.retrieve(sessionId);
}

export function constructWebhookEvent(rawBody, signature) {
  return stripeClient().webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
}
