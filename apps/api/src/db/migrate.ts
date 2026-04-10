import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

import { loadEnv } from '../config/env.js';
import { createDatabasePool } from './client.js';

const MIGRATION_LOCK_KEY = 620230409;

export async function runMigrations() {
  const env = loadEnv();
  const pool = createDatabasePool(env.DATABASE_URL, { max: 1 });
  const client = await pool.connect();
  const db = drizzle(client);

  try {
    await client.query('select pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    await migrate(db, {
      migrationsFolder: 'drizzle',
    });
  } finally {
    await client.query('select pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]);
    client.release();
    await pool.end();
  }
}

const isEntrypoint = process.argv[1]?.endsWith('migrate.ts');

if (isEntrypoint) {
  runMigrations().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
