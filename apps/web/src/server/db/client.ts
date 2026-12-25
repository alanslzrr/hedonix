import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "./schema";

const MAX_CONNECTIONS = 10;
const CONNECTION_TIMEOUT_MS = 5_000;

type Database = NodePgDatabase<typeof schema> & { $client: Pool };

let db: Database | null = null;

/** Lazily open one connection pool per process. Any PostgreSQL connection string works. */
export function getDb(): Database {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required for prediction persistence.");
  }

  if (!db) {
    const pool = new Pool({
      connectionString: databaseUrl,
      max: MAX_CONNECTIONS,
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    });
    // An idle client can lose its connection (for example, when the database restarts).
    // Without a listener, node-postgres raises that as an uncaught exception.
    pool.on("error", (error) => {
      console.error(JSON.stringify({ event: "db_pool_error", message: error.message }));
    });
    db = drizzle(pool, { schema });
  }

  return db;
}
