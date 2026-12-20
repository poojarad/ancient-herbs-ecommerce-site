// Stubbed payment layer.
//
// The default "mock" provider lets the full order flow run with no keys and
// no real charges. The Stripe / Razorpay branches show exactly where a real
// integration plugs in — fill in the SDK calls and set PAYMENT_PROVIDER +
// keys in server/.env to go live.

import crypto from "node:crypto";

const PROVIDER = process.env.PAYMENT_PROVIDER || "mock";

export function paymentProvider() {
  return PROVIDER;
}

/**
 * Charge an order. Returns { status, ref, provider }.
 * `amount` is in rupees.
 */
export async function charge({ amount, order }) {
  if (PROVIDER === "stripe") {
    // --- Real Stripe (test mode) would look like: ---
    // import Stripe from "stripe";
    // const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
    // const intent = await stripe.paymentIntents.create({
    //   amount: amount * 100, currency: "inr",
    //   metadata: { order_id: order.id },
    //   automatic_payment_methods: { enabled: true },
    // });
    // return { status: "requires_confirmation", ref: intent.id, provider: "stripe" };
    throw new Error("Stripe keys not configured. Add STRIPE_SECRET_KEY and the SDK call in payment.js.");
  }

  if (PROVIDER === "razorpay") {
    // --- Real Razorpay would look like: ---
    // import Razorpay from "razorpay";
    // const rp = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
    // const rpOrder = await rp.orders.create({ amount: amount * 100, currency: "INR", receipt: order.id });
    // return { status: "created", ref: rpOrder.id, provider: "razorpay" };
    throw new Error("Razorpay keys not configured. Add RAZORPAY_KEY_* and the SDK call in payment.js.");
  }

  // mock: instant success
  return {
    status: "paid",
    ref: "mock_" + crypto.randomBytes(6).toString("hex"),
    provider: "mock",
  };
}
