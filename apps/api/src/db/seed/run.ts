// `pnpm db:seed`: replaces ALL users and notes with a deterministic fake dataset.
// Size and seed are configurable: SEED_USERS (default 500) and SEED (default 42).
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { z } from 'zod';
import { loadConfig } from '../../config/config';
import { notes, users } from '../schema';
import { generateDataset } from './dataset';

/** Rows per INSERT; keeps every statement well under Postgres's 65,535 bind parameter limit. */
const BATCH = 2_000;

const optionsSchema = z.object({
  SEED_USERS: z.coerce.number().int().min(1).max(100_000).default(500),
  SEED: z.coerce.number().int().default(42),
});

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function main(): Promise<void> {
  const { DATABASE_URL } = loadConfig();
  const { SEED_USERS, SEED } = optionsSchema.parse(process.env);
  const started = performance.now();

  const dataset = generateDataset({ users: SEED_USERS, seed: SEED });
  const generatedMs = performance.now() - started;

  const pool = new Pool({ connectionString: DATABASE_URL });
  const db = drizzle({ client: pool });
  try {
    const { rows } = await db.execute<{ db: string }>(sql`SELECT current_database() AS db`);
    console.log(
      `Seeding ${rows[0]?.db}: ${dataset.users.length} users, ${dataset.notes.length} notes (seed ${SEED})`,
    );

    await db.transaction(async (tx) => {
      await tx.execute(sql`TRUNCATE ${notes}, ${users} RESTART IDENTITY CASCADE`);

      // Ids come from the database (uuidv7), so map them back by email.
      const idByEmail = new Map<string, string>();
      for (const batch of chunks(dataset.users, BATCH)) {
        const inserted = await tx
          .insert(users)
          .values(batch)
          .returning({ id: users.id, email: users.email });
        for (const row of inserted) idByEmail.set(row.email, row.id);
      }

      const noteRows = dataset.notes.map(({ userIndex, ...note }) => ({
        ...note,
        userId: idByEmail.get(dataset.users[userIndex]!.email)!,
      }));
      for (const batch of chunks(noteRows, BATCH)) {
        await tx.insert(notes).values(batch);
      }
    });

    // Fresh planner statistics after a bulk load.
    await db.execute(sql`ANALYZE ${users}, ${notes}`);

    const total = performance.now() - started;
    console.log(
      `Done in ${(total / 1000).toFixed(1)} s (generate ${(generatedMs / 1000).toFixed(1)} s, insert ${((total - generatedMs) / 1000).toFixed(1)} s)`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
