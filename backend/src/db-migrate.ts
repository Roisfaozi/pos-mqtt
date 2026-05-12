import { readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./db.ts";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(currentDir, "../migrations");
const DB_READY_MAX_ATTEMPTS = 20;
const DB_READY_RETRY_DELAY_MS = 2_000;

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForDatabase(): Promise<void> {
  for (let attempt = 1; attempt <= DB_READY_MAX_ATTEMPTS; attempt += 1) {
    try {
      await pool.query("SELECT 1");
      console.log(`Database connection ready on attempt ${attempt}`);
      return;
    } catch (error) {
      if (attempt === DB_READY_MAX_ATTEMPTS) {
        throw error;
      }

      console.warn(
        `Database not ready yet, retrying in ${DB_READY_RETRY_DELAY_MS}ms (attempt ${attempt}/${DB_READY_MAX_ATTEMPTS})`,
      );
      await sleep(DB_READY_RETRY_DELAY_MS);
    }
  }
}

async function ensureSchemaMigrations(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id BIGSERIAL PRIMARY KEY,
      filename VARCHAR(255) NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

async function getAppliedMigrations(): Promise<Set<string>> {
  const result = await pool.query<{ filename: string }>(
    `SELECT filename FROM schema_migrations`,
  );

  return new Set(result.rows.map((row) => row.filename));
}

async function run(): Promise<void> {
  await waitForDatabase();
  await ensureSchemaMigrations();
  const applied = await getAppliedMigrations();
  const entries = await readdir(migrationsDir);
  const files = entries.filter((entry) => entry.endsWith(".sql")).sort();

  for (const file of files) {
    if (applied.has(file)) {
      continue;
    }

    const filePath = path.join(migrationsDir, file);
    const sql = await Bun.file(filePath).text();
    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query(`INSERT INTO schema_migrations (filename) VALUES ($1)`, [file]);
      await client.query("COMMIT");
      console.log(`Applied migration: ${file}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  await pool.end();
}

run().catch(async (error) => {
  console.error("Migration failed", error);
  await pool.end();
  process.exit(1);
});
