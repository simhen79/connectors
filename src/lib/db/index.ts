import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * The Pool constructor does not connect eagerly, so a missing POSTGRES_URL only
 * surfaces at query time — which is where the `hasDatabase` guards belong.
 *
 * `max` is deliberately small. On a serverless host every warm instance keeps
 * its own pool, so a default of 10 across a few dozen instances is hundreds of
 * connections and Postgres starts refusing them. Point POSTGRES_URL at a pooled
 * connection string (pgBouncer, Neon's pooler, Supabase's transaction pooler)
 * and this stays comfortable.
 */
function createPool() {
  return new Pool({
    connectionString: process.env.POSTGRES_URL,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
}

// Next.js hot-reloads modules in development, which would otherwise leak a new
// pool on every save until Postgres runs out of connections.
const globalForDb = globalThis as unknown as { __lanesPool?: Pool };
const pool = globalForDb.__lanesPool ?? createPool();
if (process.env.NODE_ENV !== "production") globalForDb.__lanesPool = pool;

export const db = drizzle(pool, { schema });
