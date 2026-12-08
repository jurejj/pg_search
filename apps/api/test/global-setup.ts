// Runs once before the e2e suite: create the test database if needed, then migrate it.
import path from 'node:path';
import { Client, Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { TEST_DATABASE, toTestDatabaseUrl } from './test-db';

export default async function globalSetup(): Promise<void> {
  const devUrl = process.env.DATABASE_URL;
  const admin = new Client({ connectionString: devUrl });
  await admin.connect();
  try {
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [
      TEST_DATABASE,
    ]);
    // Identifiers can't be bound as parameters; TEST_DATABASE is a constant, not input.
    if (!rowCount) await admin.query(`CREATE DATABASE ${TEST_DATABASE}`);
  } finally {
    await admin.end();
  }

  const pool = new Pool({ connectionString: toTestDatabaseUrl(devUrl) });
  try {
    await migrate(drizzle({ client: pool }), {
      migrationsFolder: path.join(__dirname, '..', 'src', 'db', 'migrations'),
    });
  } finally {
    await pool.end();
  }
}
