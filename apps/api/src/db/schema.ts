// Drizzle schema: the single source of truth for the database.
// After changing it, run `pnpm db:generate` and commit the generated migration.
import { relations, sql } from 'drizzle-orm';
import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { tsvector } from './types';

/** uuidv7() is built into Postgres 18: time-ordered ids, so inserts append to the index. */
const id = () =>
  uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`);

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const users = pgTable(
  'users',
  {
    id: id(),
    name: text('name').notNull(),
    email: text('email').notNull().unique('users_email_unique'),
    bio: text('bio'),
    /**
     * Full-text search vector, kept up to date by Postgres (a stored generated column).
     * Name only for now; email and bio come later. The configuration is spelled out, which makes
     * the expression immutable, as a generated column needs. 'simple' lowercases but doesn't stem
     * or drop stop words, so names stay as written and prefix search ('jur:*') is predictable.
     * https://www.postgresql.org/docs/current/textsearch-tables.html#TEXTSEARCH-TABLES-INDEX
     */
    searchVector: tsvector('search_vector')
      .notNull()
      .generatedAlwaysAs(sql`to_tsvector('simple'::regconfig, name)`),
    ...timestamps,
  },
  (t) => [
    index('users_search_idx').using('gin', t.searchVector),
    // Trigrams of the name, for fuzzy matching (pg_trgm, enabled in migration 0003).
    // https://www.postgresql.org/docs/current/pgtrgm.html#PGTRGM-INDEX
    index('users_name_trgm_idx').using('gin', t.name.op('gin_trgm_ops')),
  ],
);

export const notes = pgTable(
  'notes',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    body: text('body').notNull(),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    ...timestamps,
  },
  (t) => [index('notes_user_id_idx').on(t.userId)],
);

export const usersRelations = relations(users, ({ many }) => ({
  notes: many(notes),
}));

export const notesRelations = relations(notes, ({ one }) => ({
  user: one(users, { fields: [notes.userId], references: [users.id] }),
}));

export type UserRow = typeof users.$inferSelect;
export type NoteRow = typeof notes.$inferSelect;
