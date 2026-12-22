// Pure coupon evaluation, shared by the /coupons routes and checkout.
// `coupon` is a DB row (snake_case) or null; `subtotal` is in rupees.

export function evaluateCoupon(coupon, subtotal) {
  if (!coupon) return { ok: false, reason: "Coupon not found" };
  if (!coupon.active) return { ok: false, reason: "This coupon is not active" };

  const now = Date.now();
  if (coupon.starts_at && new Date(coupon.starts_at).getTime() > now)
    return { ok: false, reason: "This coupon isn't valid yet" };
  if (coupon.ends_at && new Date(coupon.ends_at).getTime() < now)
    return { ok: false, reason: "This coupon has expired" };
  if (coupon.usage_limit != null && coupon.used_count >= coupon.usage_limit)
    return { ok: false, reason: "This coupon has reached its usage limit" };
  if (subtotal < coupon.min_subtotal)
    return { ok: false, reason: `Add AED ${coupon.min_subtotal - subtotal} more to use this coupon` };

  let discount = coupon.type === "percent"
    ? Math.round((subtotal * coupon.value) / 100)
    : coupon.value;
  if (coupon.type === "percent" && coupon.max_discount != null)
    discount = Math.min(discount, coupon.max_discount);
  discount = Math.max(0, Math.min(discount, subtotal));

  return { ok: true, discount, coupon };
}
