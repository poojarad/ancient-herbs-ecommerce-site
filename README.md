# Ancient Herbs

A full-stack **botanical apothecary store** for skincare & haircare raw materials —
single-origin herbs and powders, cold-pressed oils, clays, and ready-to-bottle
formulation bases. Premium emerald-and-gold storefront backed by a real API and a
PostgreSQL database, with back-office inventory and order management.

> Demo store — the checkout runs on a **mock** payment provider, so no real money is
> taken. Stripe/Razorpay integration points are stubbed and ready to wire up.

## Features

- **Storefront** — catalogue (loaded from the database) with category filters and
  live search, stock badges, cart, and a validated checkout.
- **Delivery tracking** — every order gets an ID (`AH-xxxxx`) and a live 5-stage
  fulfilment timeline (Placed → Packed → Shipped → Out for delivery → Delivered).
- **Notifications** — live bell feed + toasts for orders, shipping updates and
  low-stock alerts, pushed over Server-Sent Events.
- **Back office (inventory management)** — overview dashboard, an inventory table
  (edit stock, restock, add products — writes to the database and updates the
  storefront live) and an order board whose status changes drive the customer's
  tracking timeline.
- Checkout decrements stock inside a database transaction with row locks, so items
  can't be oversold; prices are always taken from the database, never the browser.

## Stack

| Layer     | Tech |
|-----------|------|
| Frontend  | A single static page (`public/index.html`) — HTML/CSS/vanilla JS |
| Backend   | Node + Express (ES modules) |
| Database  | PostgreSQL (via `pg`) |
| Realtime  | Server-Sent Events |
| Infra     | Docker Compose (Postgres + Adminer) |

The Express server **also serves the storefront**, so it's one process on one port —
no separate frontend build or dev server.

```
public/
  index.html                   Storefront + back office (served by the API)
  assets/ancient-herbs-logo.svg
server/
  src/
    index.js                   App bootstrap: migrate + seed, serve /api and public/
    schema.sql  seed.js  db.js
    events.js  payment.js  notify.js  constants.js
    routes/    products.js  orders.js  checkout.js  meta.js
docker-compose.yml             Postgres + Adminer
package.json                   Root scripts (db:up, dev, start, …)
```

## Prerequisites

- **Node.js 18.11+**
- **Docker** (for the PostgreSQL database)

## Run it locally

```bash
# 1. install backend dependencies
npm run install:all

# 2. start PostgreSQL (and Adminer) in Docker
npm run db:up

# 3. create the server env file (defaults match docker-compose)
cp server/.env.example server/.env

# 4. start the store + API (migrates and seeds the catalogue on first run)
npm start
```

Then open **http://localhost:4000** — the storefront, the API, and the back office
all run from there.

- **Adminer (database UI):** http://localhost:8080 — system `PostgreSQL`, server `db`,
  username / password / database all `ancientherbs`.
- `npm run dev` runs the same thing with auto-reload on file changes.
- `npm run db:reset` wipes the database volume and starts fresh.

## Try the full flow

1. Add a few materials to the basket and check out (any name, a 7+ digit phone, a
   5–6 digit PIN). You'll get an order ID.
2. Paste that ID into **Track order** to see the live delivery timeline.
3. Open **Back office → Orders** and hit **Advance ➜** — the tracking view and the
   notification bell update live.
4. **Back office → Inventory**: edit a stock number or hit **+25**; the storefront
   reflects it instantly, and crossing the reorder point fires a low-stock alert.

## Payments

The order flow works with no keys using the `mock` provider. To wire up a real
gateway, set `PAYMENT_PROVIDER=stripe` (or `razorpay`) in `server/.env`, add the
keys, and fill in the SDK call marked in `server/src/payment.js`.

## API reference (brief)

| Method | Path | Purpose |
|--------|------|---------|
| GET   | `/api/products?category=&q=` | List / filter / search products |
| POST  | `/api/products` | Add a product (back office) |
| PATCH | `/api/products/:id` | Update stock / price / reorder point |
| POST  | `/api/products/:id/restock` | Add stock (`{ amount }`) |
| POST  | `/api/checkout` | Place an order (validates stock, decrements, charges) |
| GET   | `/api/orders` · `/api/orders/:id` | Order list / single order + timeline |
| POST  | `/api/orders/:id/advance` · PATCH `/api/orders/:id/status` | Fulfilment |
| GET   | `/api/notifications` · POST `/api/notifications/mark-read` | Notifications |
| GET   | `/api/stats` | Back-office summary |
| GET   | `/api/events` | SSE stream (live updates) |

## Next steps for production

Authentication for the back office, a courier-tracking integration to advance
delivery statuses automatically, product image uploads, and a real payment gateway
(see above). The app is container-friendly and ready to deploy behind a host.
