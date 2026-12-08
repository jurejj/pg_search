import type { INestApplication } from '@nestjs/common';
import { DRIZZLE, type Db } from '../src/db/db.module';
import { notes, users, type NoteRow, type UserRow } from '../src/db/schema';

let seq = 0;

/** Inserts rows straight through Drizzle, bypassing the API, for test setup. */
export function fixtures(app: INestApplication) {
  const db = app.get<Db>(DRIZZLE);
  return {
    async user(overrides: Partial<typeof users.$inferInsert> = {}): Promise<UserRow> {
      seq += 1;
      const [row] = await db
        .insert(users)
        .values({ name: `User ${seq}`, email: `user${seq}@example.com`, ...overrides })
        .returning();
      return row!;
    },
    async note(
      userId: string,
      overrides: Partial<typeof notes.$inferInsert> = {},
    ): Promise<NoteRow> {
      seq += 1;
      const [row] = await db
        .insert(notes)
        .values({ userId, title: `Note ${seq}`, body: `Body of note ${seq}`, ...overrides })
        .returning();
      return row!;
    },
    async countNotes(): Promise<number> {
      return db.$count(notes);
    },
  };
}
