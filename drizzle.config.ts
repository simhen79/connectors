import "dotenv/config";
import { defineConfig } from "drizzle-kit";

/**
 * Migrations want a direct connection. The app's POSTGRES_URL points at a
 * pooler in production (every serverless instance keeps its own pool), and
 * poolers in transaction mode don't support the session-level locks and DDL
 * that migrations rely on.
 *
 * So: set POSTGRES_MIGRATE_URL to the provider's direct string wherever
 * migrations run. Locally there is no pooler, so POSTGRES_URL is fine and this
 * falls through to it.
 */
const url = process.env.POSTGRES_MIGRATE_URL ?? process.env.POSTGRES_URL;

if (!url) {
  throw new Error(
    "No database URL. Set POSTGRES_URL (or POSTGRES_MIGRATE_URL) before running migrations.",
  );
}

export default defineConfig({
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url },
});
