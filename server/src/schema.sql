-- Ancient Herbs schema. Safe to run repeatedly.

CREATE TABLE IF NOT EXISTS products (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  latin         TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  unit          TEXT NOT NULL DEFAULT 'unit',
  price         INTEGER NOT NULL CHECK (price >= 0),        -- rupees
  stock         INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  reorder_point INTEGER NOT NULL DEFAULT 10,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id               TEXT PRIMARY KEY,                         -- e.g. AH-10427
  customer_name    TEXT NOT NULL,
  phone            TEXT NOT NULL,
  email            TEXT NOT NULL DEFAULT '',
  address          TEXT NOT NULL,
  city             TEXT NOT NULL,
  pin              TEXT NOT NULL,
  subtotal         INTEGER NOT NULL,
  shipping         INTEGER NOT NULL,
  total            INTEGER NOT NULL,
  status           INTEGER NOT NULL DEFAULT 0,               -- index into STATUSES
  payment_status   TEXT NOT NULL DEFAULT 'pending',
  payment_ref      TEXT NOT NULL DEFAULT '',
  payment_provider TEXT NOT NULL DEFAULT 'mock',
  eta              TIMESTAMPTZ,
  placed_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_items (
  id         BIGSERIAL PRIMARY KEY,
  order_id   TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT,
  name       TEXT NOT NULL,
  unit       TEXT NOT NULL,
  qty        INTEGER NOT NULL,
  price      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS order_events (
  id       BIGSERIAL PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status   INTEGER NOT NULL,
  at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id         BIGSERIAL PRIMARY KEY,
  type       TEXT NOT NULL,              -- order | ship | stock | cart | system
  text       TEXT NOT NULL,
  order_id   TEXT,
  read       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id);
CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at DESC);

CREATE TABLE IF NOT EXISTS coupons (
  code          TEXT PRIMARY KEY,                           -- stored uppercase
  type          TEXT NOT NULL CHECK (type IN ('percent','flat')),
  value         INTEGER NOT NULL CHECK (value >= 0),        -- percent (1-100) or flat rupees
  min_subtotal  INTEGER NOT NULL DEFAULT 0,
  max_discount  INTEGER,                                    -- cap for percent coupons (rupees)
  usage_limit   INTEGER,                                    -- total redemptions allowed (NULL = unlimited)
  used_count    INTEGER NOT NULL DEFAULT 0,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  starts_at     TIMESTAMPTZ,
  ends_at       TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Discount columns on orders (idempotent).
ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_code TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount INTEGER NOT NULL DEFAULT 0;

-- Accounts: customers and the owner/admin.
CREATE TABLE IF NOT EXISTS users (
  id            BIGSERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT UNIQUE NOT NULL,
  phone         TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'customer',   -- 'customer' | 'admin'
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Link orders to a signed-in customer (nullable: guest checkout still allowed).
ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id BIGINT;

-- Product image (stored as a data URI or external URL).
ALTER TABLE products ADD COLUMN IF NOT EXISTS image TEXT;

-- Optional size variants, stored comma-separated (e.g. 'S,M,L,XL'). Used by Clothing.
ALTER TABLE products ADD COLUMN IF NOT EXISTS sizes TEXT;

-- Optional purchase cost (for gross-margin reporting).
ALTER TABLE products ADD COLUMN IF NOT EXISTS cost INTEGER;

-- Chosen size recorded on each order line (nullable).
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS size TEXT;
