import { Pool } from "pg";
import config from "../config/config.js";

// Long-running Express API: reuse a node-postgres pool against Neon's pooled endpoint.
const pool = new Pool({
  connectionString: config.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on("error", (err) => {
  console.error("Unexpected PostgreSQL pool error:", err.message);
});

/**
 * Execute a parameterized query on the shared pool.
 * @param {string} text
 * @param {unknown[]} [params]
 */
export function query(text, params = []) {
  return pool.query(text, params);
}

/**
 * Run a callback inside a single PostgreSQL transaction on one pooled client.
 * @template T
 * @param {(client: import("pg").PoolClient) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original failure when rollback fails on a broken socket.
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Probe Lakebase Postgres readiness with a bounded timeout.
 * @param {number} [timeoutMs]
 */
export async function checkDatabaseReady(timeoutMs = 3000) {
  let timer;
  try {
    await Promise.race([
      pool.query("SELECT 1"),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("Database readiness probe timed out"));
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Drain and close the PostgreSQL connection pool during shutdown.
 */
export function closePool() {
  return pool.end();
}

export default pool;
