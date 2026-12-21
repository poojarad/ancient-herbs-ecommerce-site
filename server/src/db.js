import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const connectionString =
  process.env.DATABASE_URL ||
  "postgres://ancientherbs:ancientherbs@localhost:5432/ancientherbs";

// Managed Postgres (Render, Railway, Neon, …) often requires SSL on the
// external connection string; local Docker does not. Enable SSL when the URL
// asks for it or DATABASE_SSL=true, otherwise leave it off (local dev).
const needSSL = /sslmode=require/i.test(connectionString) || process.env.DATABASE_SSL === "true";
export const pool = new pg.Pool(
  needSSL ? { connectionString, ssl: { rejectUnauthorized: false } } : { connectionString }
);

export function query(text, params) {
  return pool.query(text, params);
}

// Run a function inside a transaction with a dedicated client.
export async function withTx(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Wait for Postgres to accept connections (Docker may still be starting).
export async function waitForDb({ retries = 20, delayMs = 1500 } = {}) {
  for (let i = 1; i <= retries; i++) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (err) {
      if (i === retries) throw err;
      console.log(`  …database not ready (attempt ${i}/${retries}), retrying`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

export async function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
  await pool.query(sql);
}
