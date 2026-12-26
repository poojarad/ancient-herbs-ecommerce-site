import "dotenv/config";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { pool, query, waitForDb, migrate } from "./db.js";

// Create/update the owner (admin) account from env vars. Without them, the
// back office stays locked — no insecure default password on a public site.
export async function ensureAdmin() {
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "";
  if (!email || !password) {
    console.log("  (ADMIN_EMAIL / ADMIN_PASSWORD not set — owner login is disabled until you set them)");
    return;
  }
  const hash = await bcrypt.hash(password, 10);
  await query(
    `INSERT INTO users (name, email, phone, password_hash, role)
     VALUES ('Owner', $1, '', $2, 'admin')
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'admin'`,
    [email, hash]
  );
  console.log(`  owner account ready for ${email}`);
}

const P = (name, latin, category, price, unit, stock, reorder, description, sizes = null, cost = null) => ({
  id: crypto.randomUUID().slice(0, 8),
  name, latin, category, price, unit, stock, reorder_point: reorder, description, sizes, cost,
});

// Women's dresses — also added to existing databases by ensureSampleDresses().
export const SAMPLE_DRESSES = [
  { name: "Indigo Block-Print Maxi Dress", price: 260, stock: 35, reorder: 8, sizes: "XS,S,M,L,XL", cost: 150, desc: "Flowing cotton maxi, hand block-printed with natural indigo." },
  { name: "Madder-Dyed Wrap Dress", price: 230, stock: 30, reorder: 8, sizes: "S,M,L,XL", cost: 130, desc: "Elegant wrap dress dyed with madder root, in breathable cotton." },
  { name: "Turmeric Linen Shift Dress", price: 210, stock: 28, reorder: 8, sizes: "XS,S,M,L", cost: 120, desc: "Minimal linen shift in warm, turmeric-dyed tones." },
  { name: "Pomegranate A-Line Dress", price: 245, stock: 25, reorder: 8, sizes: "S,M,L,XL", cost: 140, desc: "A-line dress coloured with pomegranate-rind botanical dye." },
];

export const SEED_PRODUCTS = [
  P("Manjistha Root Powder", "Rubia cordifolia", "Raw Herbs", 460, "100g", 72, 15, "Prized brightening root for uneven tone and clarifying masks."),
  P("Bhringraj Powder", "Eclipta alba", "Raw Herbs", 390, "100g", 8, 15, "The 'king of hair' — milled leaf for strengthening scalp blends."),
  P("Brahmi Powder", "Bacopa monnieri", "Raw Herbs", 410, "100g", 54, 15, "Cooling herb traditionally infused into hair and scalp oils."),
  P("Amla Fruit Powder", "Emblica officinalis", "Raw Herbs", 330, "100g", 120, 20, "Vitamin-rich fruit for shine-boosting rinses and henna blends."),
  P("Licorice Root Powder", "Glycyrrhiza glabra", "Skincare", 520, "100g", 40, 12, "Mulethi — soothing, tone-evening root for serums and masks."),
  P("Rose Petal Powder", "Rosa damascena", "Skincare", 580, "50g", 9, 10, "Finely milled Damask petals for calming, fragrant face packs."),
  P("Kaolin Clay, White", "Kaolinite", "Skincare", 240, "200g", 200, 30, "Gentlest cosmetic clay — the base of masks for sensitive skin."),
  P("Rhassoul Clay", "Moroccan lava clay", "Skincare", 420, "200g", 4, 20, "Mineral-rich clay that cleanses without stripping; hair & skin."),
  P("Sandalwood Powder", "Santalum album", "Skincare", 1250, "50g", 26, 8, "Chandan — cooling, aromatic wood for luxe brightening packs."),
  P("Hibiscus Petal Powder", "Hibiscus rosa-sinensis", "Haircare", 300, "100g", 63, 15, "Natural conditioner that adds slip and body to hair masks."),
  P("Shikakai Powder", "Acacia concinna", "Haircare", 280, "100g", 88, 20, "Mild foaming cleanser for traditional sulphate-free hair wash."),
  P("Reetha / Soapnut Powder", "Sapindus mukorossi", "Haircare", 260, "100g", 15, 20, "Saponin-rich wash base; pairs with shikakai and amla."),
  P("Fenugreek Seed Powder", "Trigonella foenum", "Haircare", 220, "100g", 47, 15, "Methi — mucilaginous seed for anti-dandruff and growth masks."),
  P("Kumkumadi Oil Base", "Saffron formulation", "Formulations", 1480, "30ml", 22, 8, "Classic saffron-infused facial oil base, ready to bottle."),
  P("Bhringraj Hair Oil", "Infused oil", "Formulations", 640, "100ml", 33, 10, "Sesame-base oil slow-infused with bhringraj and amla."),
  P("Bakuchiol Extract 10%", "Psoralea corylifolia", "Formulations", 1890, "15ml", 6, 8, "Babchi-derived retinol alternative for actives and serums."),
  P("Tamanu Oil, Cold-Pressed", "Calophyllum inophyllum", "Formulations", 720, "50ml", 41, 10, "Deep green repairing oil for scar, blemish and barrier care."),
  P("Vetiver Hydrosol", "Chrysopogon zizanioides", "Formulations", 380, "100ml", 58, 15, "Earthy cooling floral water for toners and mists."),
  P("Herbal-Dyed Cotton Kurta", "", "Clothing", 1450, "piece", 40, 10, "Breathable cotton kurta, plant-dyed with indigo and madder root.", "S,M,L,XL"),
  P("Organic Cotton Tee", "", "Clothing", 890, "piece", 75, 20, "Soft organic cotton tee in herbal-dyed earthy tones.", "S,M,L,XL,XXL"),
  P("Ayurvedic Cotton Scarf", "", "Clothing", 650, "piece", 60, 15, "Lightweight scarf dyed with turmeric and pomegranate rind.", "Free size"),
  ...SAMPLE_DRESSES.map((d) => P(d.name, "", "Clothing", d.price, "piece", d.stock, d.reorder, d.desc, d.sizes, d.cost)),
];

export async function seedIfEmpty({ force = false } = {}) {
  const { rows } = await query("SELECT COUNT(*)::int AS n FROM products");
  if (rows[0].n > 0 && !force) {
    console.log(`  catalogue already has ${rows[0].n} products — skipping seed`);
    return;
  }
  if (force) await query("TRUNCATE products RESTART IDENTITY CASCADE");

  for (const p of SEED_PRODUCTS) {
    await query(
      `INSERT INTO products (id, name, latin, category, description, unit, price, stock, reorder_point, sizes, cost)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [p.id, p.name, p.latin, p.category, p.description, p.unit, p.price, p.stock, p.reorder_point, p.sizes, p.cost]
    );
  }
  await query(
    `INSERT INTO coupons (code, type, value, min_subtotal, max_discount, usage_limit) VALUES
       ('HERB10', 'percent', 10, 0, 200, NULL),
       ('WELCOME100', 'flat', 100, 800, NULL, NULL),
       ('FESTIVE20', 'percent', 20, 1500, 500, 100)
     ON CONFLICT (code) DO NOTHING`
  );
  await query(
    `INSERT INTO notifications (type, text) VALUES ('system', 'Stockroom seeded with ${SEED_PRODUCTS.length} Ancient Herbs materials and 3 coupons.')`
  );
  console.log(`  seeded ${SEED_PRODUCTS.length} products and demo coupons`);
}

// Add women's dresses to an existing catalogue (idempotent — keyed on the first name).
export async function ensureSampleDresses() {
  const { rows } = await query("SELECT 1 FROM products WHERE name = $1 LIMIT 1", [SAMPLE_DRESSES[0].name]);
  if (rows.length) return;
  for (const d of SAMPLE_DRESSES) {
    await query(
      `INSERT INTO products (id, name, latin, category, description, unit, price, stock, reorder_point, sizes, cost)
       VALUES ($1,$2,'','Clothing',$3,'piece',$4,$5,$6,$7,$8)`,
      [crypto.randomUUID().slice(0, 8), d.name, d.desc, d.price, d.stock, d.reorder, d.sizes, d.cost]
    );
  }
  console.log("  added women's dresses to the catalogue");
}

// Royalty-free product photos (Pexels License: free for commercial use, no
// attribution required). Served from /public/img. Owner-uploaded images
// (stored as data: URIs) are never overwritten — only null or managed /img/ ones.
export const PRODUCT_IMAGES = {
  "Manjistha Root Powder": "/img/6220707.jpg",
  "Bhringraj Powder": "/img/7615621.jpg",
  "Brahmi Powder": "/img/4198929.jpg",
  "Amla Fruit Powder": "/img/1340116.jpg",
  "Licorice Root Powder": "/img/6220709.jpg",
  "Rose Petal Powder": "/img/31717499.jpg",
  "Kaolin Clay, White": "/img/6167443.jpg",
  "Rhassoul Clay": "/img/9775018.jpg",
  "Sandalwood Powder": "/img/4198928.jpg",
  "Hibiscus Petal Powder": "/img/28902716.jpg",
  "Shikakai Powder": "/img/4198928.jpg",
  "Reetha / Soapnut Powder": "/img/10487771.jpg",
  "Fenugreek Seed Powder": "/img/10487771.jpg",
  "Kumkumadi Oil Base": "/img/14535052.jpg",
  "Bhringraj Hair Oil": "/img/8054393.jpg",
  "Bakuchiol Extract 10%": "/img/30229014.jpg",
  "Tamanu Oil, Cold-Pressed": "/img/35899861.jpg",
  "Vetiver Hydrosol": "/img/12037266.jpg",
  "Herbal-Dyed Cotton Kurta": "/img/4256573.jpg",
  "Organic Cotton Tee": "/img/34156906.jpg",
  "Ayurvedic Cotton Scarf": "/img/2171218.jpg",
  "Indigo Block-Print Maxi Dress": "/img/14452579.jpg",
  "Madder-Dyed Wrap Dress": "/img/12915247.jpg",
  "Turmeric Linen Shift Dress": "/img/6976789.jpg",
  "Pomegranate A-Line Dress": "/img/12941492.jpg",
};

export async function ensureProductImages() {
  let n = 0;
  for (const [name, img] of Object.entries(PRODUCT_IMAGES)) {
    const r = await query(
      `UPDATE products SET image = $1 WHERE name = $2 AND (image IS NULL OR image LIKE '/img/%')`,
      [img, name]
    );
    n += r.rowCount || 0;
  }
  if (n) console.log(`  set product images on ${n} products`);
}

// Allow running directly:  node src/seed.js [--force]
const isMain = process.argv[1] && process.argv[1].endsWith("seed.js");
if (isMain) {
  const force = process.argv.includes("--force");
  (async () => {
    await waitForDb();
    await migrate();
    await seedIfEmpty({ force });
    await pool.end();
    console.log("Done.");
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
