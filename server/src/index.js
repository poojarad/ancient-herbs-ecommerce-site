import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

import { waitForDb, migrate, pool } from "./db.js";
import { seedIfEmpty, ensureAdmin, ensureSampleDresses, ensureProductImages } from "./seed.js";
import { sseHandler } from "./events.js";
import { paymentProvider } from "./payment.js";

import auth from "./routes/auth.js";
import products from "./routes/products.js";
import orders from "./routes/orders.js";
import checkout from "./routes/checkout.js";
import coupons from "./routes/coupons.js";
import analytics from "./routes/analytics.js";
import recommendations from "./routes/recommendations.js";
import customers from "./routes/customers.js";
import webhooks from "./routes/webhooks.js";
import meta from "./routes/meta.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "../../public");
const PORT = process.env.PORT || 4000;

const app = express();
app.set("trust proxy", true); // correct https in redirect URLs behind Render's proxy

// Stripe webhook needs the raw body, so mount it before the JSON parser.
app.use("/api/webhooks", webhooks);
app.use(express.json());

// ---- API ----
app.get("/api/health", (_req, res) => res.json({ ok: true, payment: paymentProvider() }));
app.get("/api/events", sseHandler);
app.use("/api/auth", auth);
app.use("/api/products", products);
app.use("/api/orders", orders);
app.use("/api/checkout", checkout);
app.use("/api/coupons", coupons);
app.use("/api/analytics", analytics);
app.use("/api/recommendations", recommendations);
app.use("/api/customers", customers);
app.use("/api", meta);
app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

// ---- Static storefront ----
app.use(express.static(PUBLIC_DIR));
app.get("*", (_req, res) => res.sendFile(path.join(PUBLIC_DIR, "index.html")));

// ---- Error handler ----
app.use((err, _req, res, _next) => {
  console.error("API error:", err);
  res.status(500).json({ error: "Internal server error" });
});

async function start() {
  console.log("Ancient Herbs starting…");
  await waitForDb();
  await migrate();
  await seedIfEmpty();
  await ensureSampleDresses();
  await ensureProductImages();
  await ensureAdmin();
  app.listen(PORT, () => {
    console.log(`\n  ➜  Store + API ready at http://localhost:${PORT}`);
    console.log(`  ➜  Payments: ${paymentProvider()}${paymentProvider() === "mock" ? " (demo — no real charges)" : " (live gateway)"}\n`);
  });
}

start().catch(async (err) => {
  console.error("Failed to start server:", err.message);
  await pool.end().catch(() => {});
  process.exit(1);
});
