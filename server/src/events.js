// Tiny Server-Sent Events hub so the storefront and back office get live
// updates (new notifications, order status changes) without polling.

const clients = new Set();

export function sseHandler(req, res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });
  res.write(`event: ping\ndata: "connected"\n\n`);
  clients.add(res);

  const keepAlive = setInterval(() => {
    try { res.write(`event: ping\ndata: "keepalive"\n\n`); } catch { /* noop */ }
  }, 25000);

  req.on("close", () => {
    clearInterval(keepAlive);
    clients.delete(res);
  });
}

// Broadcast an event to every connected client.
export function broadcast(type, payload) {
  const data = JSON.stringify(payload ?? {});
  for (const res of clients) {
    try {
      res.write(`event: ${type}\ndata: ${data}\n\n`);
    } catch {
      clients.delete(res);
    }
  }
}
