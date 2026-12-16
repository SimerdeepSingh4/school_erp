import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import config from "../config/config.js";
import { normalizePostgresUrl } from "./client.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.resolve(__dirname, "../../migrations");

/**
 * Apply pending SQL migrations using Neon's direct (unpooled) connection.
 */
export async function runMigrations() {
  const client = new Client({
    connectionString: normalizePostgresUrl(config.DATABASE_URL_UNPOOLED),
    connectionTimeoutMillis: 15_000,
  });

  await client.connect();
  try {
    // Use the direct connection to coordinate migration runners for this database.
    await client.query("SELECT pg_advisory_lock(726410171)");
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const entries = await fs.readdir(migrationsDir, { withFileTypes: true });
    const files = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
      .map((entry) => entry.name)
      .sort();

    const appliedResult = await client.query(
      "SELECT version FROM schema_migrations"
    );
    const applied = new Set(appliedResult.rows.map((row) => row.version));

    const executed = [];
    for (const file of files) {
      if (applied.has(file)) {
        continue;
      }

      const sql = await fs.readFile(path.join(migrationsDir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (version) VALUES ($1)",
          [file]
        );
        await client.query("COMMIT");
        executed.push(file);
      } catch (error) {
        await client.query("ROLLBACK");
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(`Migration ${file} failed: ${detail}`, { cause: error });
      }
    }

    return executed;
  } finally {
    await client.end();
  }
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isEntrypoint) {
  runMigrations()
    .then((executed) => {
      if (executed.length === 0) {
        console.log("Migrations up to date.");
      } else {
        console.log(`Applied migrations: ${executed.join(", ")}`);
      }
    })
    .catch((error) => {
      console.error("Migration failed:", error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
