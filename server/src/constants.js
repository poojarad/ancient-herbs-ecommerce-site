// Shared domain constants for the API.

export const STATUSES = ["Placed", "Packed", "Shipped", "Out for delivery", "Delivered"];

export const CATEGORIES = ["Raw Herbs", "Skincare", "Haircare", "Formulations", "Clothing"];

export const FREE_SHIPPING_THRESHOLD = 1500; // rupees
export const SHIPPING_FEE = 79; // rupees

export function shippingFor(subtotal) {
  return subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0 ? 0 : SHIPPING_FEE;
}
