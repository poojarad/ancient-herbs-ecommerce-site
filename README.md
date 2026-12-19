# Ancient Herbs

A premium **botanical apothecary storefront** for skincare & haircare raw materials —
single-origin herbs and powders, cold-pressed oils, clays, and ready-to-bottle
formulation bases. Built as a single, self-contained web page in deep emerald and gold.

> Demo storefront — no real payment is taken, and all data is stored locally in the
> visitor's own browser.

## Features

- **Storefront** — product catalogue with category filters and live search, stock
  status badges, and add-to-cart.
- **Cart & checkout** — slide-in basket with quantity controls, a free-shipping
  threshold, and a validated checkout that issues an order ID.
- **Delivery tracking** — every order gets a 5-stage fulfilment timeline
  (Placed → Packed → Shipped → Out for delivery → Delivered).
- **Notifications** — a bell feed plus toast messages for cart adds, new orders,
  shipping updates, and low-stock alerts.
- **Back office (inventory management)** — an admin area with an overview dashboard,
  an inventory table (edit stock, restock, add products — changes show on the
  storefront instantly), and an order board whose status changes drive the
  customer's tracking timeline.
- **Light & dark themes**, responsive down to phone width.

## How to view it

It's a single static page with no build step and no dependencies.

- **Open locally:** download the repo and double-click `index.html`.
- **Host it free on GitHub Pages:** repository **Settings → Pages → Build and
  deployment → Deploy from a branch**, choose `main` / `root`, save. Your store
  goes live at `https://poojarad.github.io/ancient-herbs-ecommerce-site/`.

The only external resource is Google Fonts (Fraunces + Inter); everything else —
styles, scripts, and the botanical artwork — is inlined in the page.

## Project structure

```
index.html                     The entire storefront + back office (HTML/CSS/JS)
assets/ancient-herbs-logo.svg  Premium logo sheet (primary, emblem, stacked)
README.md
```

## Data & persistence

Products, cart, orders, and notifications are kept in the browser's `localStorage`,
so they persist on the same device/browser but are not shared between visitors or
sent anywhere. This makes it a complete, self-contained demo. To run a real store
you would add a backend (database + payments + courier tracking); the UI here is a
ready starting point for that.

## Branding

Deep emerald (`#123d28`) with a champagne-gold accent (`#c6a15b`), set in Fraunces
(display) and Inter (text). The logo sheet in `assets/` includes a primary lockup,
a gold-on-emerald emblem for dark backgrounds, and a stacked version for square
spaces.
