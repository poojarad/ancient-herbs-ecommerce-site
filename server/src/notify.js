import { query } from "./db.js";
import { broadcast } from "./events.js";

// Insert a notification row and push it to connected clients.
export async function pushNotification(type, text, orderId = null) {
  const { rows } = await query(
    `INSERT INTO notifications (type, text, order_id)
     VALUES ($1, $2, $3)
     RETURNING id, type, text, order_id AS "orderId", read, created_at AS "createdAt"`,
    [type, text, orderId]
  );
  broadcast("notification", rows[0]);
  return rows[0];
}
