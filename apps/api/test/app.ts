import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { DRIZZLE, type Db } from '../src/db/db.module';
import { TEST_DATABASE } from './test-db';

/** Boots the full app (same setup as main.ts) against the test database. */
export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = configureApp(moduleRef.createNestApplication());
  await app.init();
  return app;
}

/** Empties every table in the public schema. Call in beforeEach for isolated tests. */
export async function resetDatabase(app: INestApplication): Promise<void> {
  const db = app.get<Db>(DRIZZLE);
  const { rows } = await db.execute<{ current_database: string }>(sql`SELECT current_database()`);
  if (rows[0]?.current_database !== TEST_DATABASE) {
    throw new Error(`Refusing to truncate ${rows[0]?.current_database ?? 'unknown database'}`);
  }
  const tables = await db.execute<{ tablename: string }>(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
  );
  if (tables.rows.length === 0) return;
  const names = sql.join(
    tables.rows.map((t) => sql.identifier(t.tablename)),
    sql`, `,
  );
  await db.execute(sql`TRUNCATE ${names} RESTART IDENTITY CASCADE`);
}
