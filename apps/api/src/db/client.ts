import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import type * as schema from './schema.js';

export type AppDatabase = NodePgDatabase<typeof schema>;

const DEFAULT_DATABASE_POOL_MAX = 4;
const DEFAULT_DATABASE_POOL_IDLE_TIMEOUT_MS = 30_000;

type DatabasePoolOptions = {
  idleTimeoutMillis?: number;
  max?: number;
};

export function createDatabasePool(
  connectionString: string,
  options: DatabasePoolOptions = {},
) {
  return new Pool({
    connectionString,
    max: options.max ?? DEFAULT_DATABASE_POOL_MAX,
    idleTimeoutMillis:
      options.idleTimeoutMillis ?? DEFAULT_DATABASE_POOL_IDLE_TIMEOUT_MS,
  });
}

export function createDatabase(
  connectionString: string,
  options: DatabasePoolOptions = {},
) {
  const pool = createDatabasePool(connectionString, options);
  return {
    pool,
    db: drizzle(pool),
  };
}
