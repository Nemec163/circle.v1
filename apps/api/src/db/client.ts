import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import type * as schema from './schema.js';

export type AppDatabase = NodePgDatabase<typeof schema>;

export function createDatabasePool(connectionString: string) {
  return new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
  });
}

export function createDatabase(connectionString: string) {
  const pool = createDatabasePool(connectionString);
  return {
    pool,
    db: drizzle(pool),
  };
}
