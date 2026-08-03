import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// The Pool constructor does not connect eagerly, so a missing POSTGRES_URL only
// surfaces at query time — which is where `hasDatabase` guards belong.
const pool = new Pool({ connectionString: process.env.POSTGRES_URL });

export const db = drizzle(pool, { schema });
