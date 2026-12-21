import { Router } from "express";
import { query } from "../db.js";
import { evaluateCoupon } from "../coupons-logic.js";
import { requireAdmin } from "../auth.js";

const router = Router();

const serialize = (r) => ({
  code: r.code,
  type: r.type,
  value: r.value,
  minSubtotal: r.min_subtotal,
  maxDiscount: r.max_discount,
  usageLimit: r.usage_limit,
  usedCount: r.used_count,
  active: r.active,
  startsAt: r.starts_at,
  endsAt: r.ends_at,
  createdAt: r.created_at,
});

// GET /api/coupons  (admin list)
router.get("/", requireAdmin, async (_req, res, next) => {
  try {
    const { rows } = await query("SELECT * FROM coupons ORDER BY created_at DESC");
    res.json(rows.map(serialize));
  } catch (e) { next(e); }
});

// POST /api/coupons/validate  { code, subtotal }  (storefront preview)
router.post("/validate", async (req, res, next) => {
  try {
    const code = String(req.body?.code || "").trim().toUpperCase();
    const subtotal = Math.max(0, Math.floor(Number(req.body?.subtotal) || 0));
    if (!code) return res.status(400).json({ ok: false, reason: "Enter a coupon code" });
    const { rows } = await query("SELECT * FROM coupons WHERE code = $1", [code]);
    const result = evaluateCoupon(rows[0], subtotal);
    if (!result.ok) return res.status(200).json({ ok: false, reason: result.reason, code });
    res.json({ ok: true, code, discount: result.discount, type: result.coupon.type, value: result.coupon.value });
  } catch (e) { next(e); }
});

// POST /api/coupons  (admin create)
router.post("/", requireAdmin, async (req, res, next) => {
  try {
    const b = req.body || {};
    const code = String(b.code || "").trim().toUpperCase();
    const type = b.type === "flat" ? "flat" : "percent";
    const value = Math.max(0, Math.floor(Number(b.value) || 0));
    if (!code) return res.status(400).json({ error: "code is required" });
    if (!(value > 0)) return res.status(400).json({ error: "value must be greater than 0" });
    if (type === "percent" && value > 100) return res.status(400).json({ error: "percent value cannot exceed 100" });
    const minSubtotal = Math.max(0, Math.floor(Number(b.minSubtotal) || 0));
    const maxDiscount = b.maxDiscount != null && b.maxDiscount !== "" ? Math.max(0, Math.floor(Number(b.maxDiscount))) : null;
    const usageLimit = b.usageLimit != null && b.usageLimit !== "" ? Math.max(1, Math.floor(Number(b.usageLimit))) : null;
    const active = b.active !== false;
    try {
      const { rows } = await query(
        `INSERT INTO coupons (code, type, value, min_subtotal, max_discount, usage_limit, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [code, type, value, minSubtotal, maxDiscount, usageLimit, active]
      );
      res.status(201).json(serialize(rows[0]));
    } catch (err) {
      if (err.code === "23505") return res.status(409).json({ error: "A coupon with that code already exists" });
      throw err;
    }
  } catch (e) { next(e); }
});

// PATCH /api/coupons/:code  (toggle active / edit)
router.patch("/:code", requireAdmin, async (req, res, next) => {
  try {
    const code = req.params.code.toUpperCase();
    const fields = [];
    const params = [];
    const map = { active: "active", value: "value", minSubtotal: "min_subtotal", maxDiscount: "max_discount", usageLimit: "usage_limit" };
    for (const [k, col] of Object.entries(map)) {
      if (req.body[k] !== undefined) {
        params.push(k === "active" ? !!req.body[k] : (req.body[k] === null || req.body[k] === "" ? null : Math.floor(Number(req.body[k]))));
        fields.push(`${col} = $${params.length}`);
      }
    }
    if (!fields.length) return res.status(400).json({ error: "nothing to update" });
    params.push(code);
    const { rows } = await query(`UPDATE coupons SET ${fields.join(", ")} WHERE code = $${params.length} RETURNING *`, params);
    if (!rows.length) return res.status(404).json({ error: "Coupon not found" });
    res.json(serialize(rows[0]));
  } catch (e) { next(e); }
});

// DELETE /api/coupons/:code
router.delete("/:code", requireAdmin, async (req, res, next) => {
  try {
    const { rowCount } = await query("DELETE FROM coupons WHERE code = $1", [req.params.code.toUpperCase()]);
    if (!rowCount) return res.status(404).json({ error: "Coupon not found" });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

export default router;
