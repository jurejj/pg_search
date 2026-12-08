import { z } from 'zod';
import { idSchema, paginationQuerySchema } from './common.js';
import { noteListItemSchema } from './notes.js';

/**
 * Search by user name. Every word matches as a prefix (full text), and plain words also match
 * fuzzily, by trigram similarity (pg_trgm), to catch typos.
 *
 * - GET /api/search:       users whose name matches.
 * - GET /api/search/notes: notes whose author's name matches (notes JOIN users).
 */
export const searchQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(500, 'Query is too long (max 500)').default(''),
});

export type SearchQuery = z.infer<typeof searchQuerySchema>;

/** How a user's name matched. For a note, these describe its author's name. */
const nameMatchFields = {
  /** How the name matched: full text (exact word or prefix), or only fuzzily (trigrams). */
  match: z.enum(['fulltext', 'fuzzy']),
  /** ts_rank(search_vector, query): higher is better. ~0 for fuzzy-only matches. */
  rank: z.number(),
  /** strict_word_similarity(text, name), 0–1. null when the search had no fuzzy part. */
  similarity: z.number().nullable(),
};

export const userHitSchema = z.object({
  id: idSchema,
  name: z.string(),
  email: z.string(),
  ...nameMatchFields,
});

export type UserHit = z.infer<typeof userHitSchema>;

/** A note (as in the notes list, with its author), and how the author's name matched. */
export const noteHitSchema = noteListItemSchema.extend(nameMatchFields);

export type NoteHit = z.infer<typeof noteHitSchema>;

/** One SQL statement as it was sent to Postgres: text with $1… placeholders, and the bound values. */
export const sqlStatementSchema = z.object({
  text: z.string(),
  params: z.array(z.unknown()),
});

export type SqlStatement = z.infer<typeof sqlStatementSchema>;

/** What both searches return besides their results. */
const searchResponseBase = {
  query: z.object({
    q: z.string(),
    /** What Postgres parsed q into, e.g. 'jur':* & 'smi':*. Empty when nothing searchable was left. */
    tsquery: z.string(),
    /** The fuzzy part: the text compared with names, and the minimum similarity. null when off. */
    fuzzy: z.object({ text: z.string(), threshold: z.number() }).nullable(),
  }),
  limit: z.number().int(),
  offset: z.number().int(),
  /** Why there are no results without any searching, e.g. the query had no words. */
  hint: z.string().nullable(),
  debug: z.object({
    sql: z.array(sqlStatementSchema),
    /** Time spent running the SQL above, in milliseconds. */
    tookMs: z.number(),
  }),
};

/** GET /api/search */
export const userSearchResponseSchema = z.object({
  ...searchResponseBase,
  users: z.array(userHitSchema),
  total: z.object({ users: z.number().int().min(0) }),
});

export type UserSearchResponse = z.infer<typeof userSearchResponseSchema>;

/** GET /api/search/notes */
export const noteSearchResponseSchema = z.object({
  ...searchResponseBase,
  notes: z.array(noteHitSchema),
  total: z.object({ notes: z.number().int().min(0) }),
});

export type NoteSearchResponse = z.infer<typeof noteSearchResponseSchema>;
